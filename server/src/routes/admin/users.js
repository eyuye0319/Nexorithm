// Administrator account management (Super Admin only). Admins never self-register.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { config } from '../../config/env.js';
import { ah, badRequest, notFound, conflict } from '../../lib/errors.js';
import { requireRole, DEPT_BY_ROLE } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { randomToken, hmac } from '../../lib/crypto.js';
import { sendMail } from '../../lib/mailer.js';
import { hashPassword } from '../auth.js';
import { audit } from '../../services/audit.js';

const router = Router();
router.use(requireRole('SUPER_ADMIN'));

const adminSelect = {
  id: true, email: true, role: true, status: true, lastLoginAt: true, createdAt: true,
  adminProfile: { select: { fullName: true, department: true, title: true } },
};

router.get('/users', ah(async (_req, res) => {
  const users = await prisma.user.findMany({ where: { role: { not: 'SURVIVOR' } }, select: adminSelect, orderBy: { createdAt: 'asc' } });
  const counts = await prisma.caseAssignment.groupBy({ by: ['assignedAdminId'], where: { status: { not: 'COMPLETED' } }, _count: true });
  const open = Object.fromEntries(counts.map((c) => [c.assignedAdminId, c._count]));
  res.json({ users: users.map((u) => ({ ...u, openAssignments: open[u.id] ?? 0 })) });
}));

const createSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  fullName: z.string().trim().min(2).max(100),
  role: z.enum(['LEGAL_ADMIN', 'MEDICAL_ADMIN', 'PSYCH_ADMIN']), // single Super Admin in this MVP
  title: z.string().trim().max(100).optional().or(z.literal('')),
});

router.post('/users', validate(createSchema), ah(async (req, res) => {
  const d = req.body;
  if (await prisma.user.findUnique({ where: { email: d.email } })) throw conflict('email_in_use', 'An account with this email already exists.');
  const center = await prisma.administratorProfile.findUnique({ where: { userId: req.user.id }, select: { supportCenterId: true } });
  const user = await prisma.user.create({
    data: {
      email: d.email,
      // Unusable random password; the admin sets their own via the emailed setup link.
      passwordHash: await hashPassword(randomToken(32)),
      role: d.role,
      adminProfile: { create: { fullName: d.fullName, department: DEPT_BY_ROLE[d.role], title: d.title || null, createdById: req.user.id, supportCenterId: center?.supportCenterId ?? null } },
    },
    select: adminSelect,
  });
  const token = randomToken(32);
  await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hmac(token), expiresAt: new Date(Date.now() + 24 * 3600_000) } });
  await sendMail({
    to: d.email,
    subject: 'Your administrator account',
    text: `An administrator account was created for you. Set your password within 24 hours:\n${config.clientOrigin}/reset-password?token=${token}\n`,
  });
  await audit(req, { action: 'admin.created', entityType: 'user', entityId: user.id, context: { role: d.role } });
  res.status(201).json({ user, setupEmailSent: true });
}));

router.patch('/users/:id/status', validate(z.object({ status: z.enum(['ACTIVE', 'SUSPENDED', 'DEACTIVATED']), reason: z.string().trim().min(3).max(500) })), ah(async (req, res) => {
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target || target.role === 'SURVIVOR') throw notFound('user_not_found');
  if (target.id === req.user.id) throw badRequest('cannot_change_own_status');
  await prisma.user.update({ where: { id: target.id }, data: { status: req.body.status } });
  if (req.body.status !== 'ACTIVE') {
    await prisma.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  await audit(req, { action: 'admin.status_changed', entityType: 'user', entityId: target.id, context: { from: target.status, to: req.body.status, reason: req.body.reason } });
  res.json({ ok: true });
}));

export default router;
