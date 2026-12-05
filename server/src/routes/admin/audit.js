// Audit log review (read-only — there are no update/delete routes, and the DB rejects them)
// and the human-led privacy incident process.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { ah, notFound } from '../../lib/errors.js';
import { requireRole, ADMIN_ROLES } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { audit } from '../../services/audit.js';
import { notifySuperAdmins } from '../../services/notifications.js';

const router = Router();

const q = z.object({
  actorId: z.string().uuid().optional(),
  action: z.string().trim().max(80).optional(),
  success: z.enum(['true', 'false']).optional(),
  entityId: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

router.get('/audit', requireRole('SUPER_ADMIN'), validate(q, 'query'), ah(async (req, res) => {
  const { actorId, action, success, entityId, page } = req.validQuery;
  const where = {
    ...(actorId ? { actorId } : {}),
    ...(action ? { action: { startsWith: action } } : {}),
    ...(success ? { success: success === 'true' } : {}),
    ...(entityId ? { entityId } : {}),
  };
  const take = 50;
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take, skip: (page - 1) * take }),
    prisma.auditLog.count({ where }),
  ]);
  const actorIds = [...new Set(items.map((i) => i.actorId).filter(Boolean))];
  const actors = await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, email: true, role: true } });
  const byId = Object.fromEntries(actors.map((a) => [a.id, a]));
  res.json({
    // Survivor accounts are shown by role only, not email.
    items: items.map((i) => ({ ...i, actorEmail: byId[i.actorId] && byId[i.actorId].role !== 'SURVIVOR' ? byId[i.actorId].email : null })),
    total, page, pageSize: take,
  });
}));

// Any administrator can raise a privacy concern; only the Super Admin reviews it.
router.post('/privacy-incidents', requireRole(...ADMIN_ROLES), validate(z.object({
  description: z.string().trim().min(10).max(4000),
  subjectAdminId: z.string().uuid().optional().nullable(),
  relatedAuditId: z.string().uuid().optional().nullable(),
})), ah(async (req, res) => {
  const pi = await prisma.privacyIncident.create({ data: { ...req.body, reportedById: req.user.id } });
  await notifySuperAdmins('privacy_incident', { id: pi.id.slice(0, 8) }, '/admin/privacy');
  await audit(req, { action: 'privacy_incident.reported', entityType: 'privacy_incident', entityId: pi.id });
  res.status(201).json({ incident: pi });
}));

router.get('/privacy-incidents', requireRole('SUPER_ADMIN'), ah(async (_req, res) => {
  res.json({ incidents: await prisma.privacyIncident.findMany({ orderBy: { createdAt: 'desc' } }) });
}));

router.patch('/privacy-incidents/:id', requireRole('SUPER_ADMIN'), validate(z.object({
  status: z.enum(['OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED']),
  resolution: z.string().trim().max(4000).optional(),
})), ah(async (req, res) => {
  const pi = await prisma.privacyIncident.findUnique({ where: { id: req.params.id } });
  if (!pi) throw notFound();
  const updated = await prisma.privacyIncident.update({ where: { id: pi.id }, data: { status: req.body.status, resolution: req.body.resolution ?? pi.resolution, reviewedById: req.user.id } });
  await audit(req, { action: 'privacy_incident.reviewed', entityType: 'privacy_incident', entityId: pi.id, context: { from: pi.status, to: req.body.status } });
  res.json({ incident: updated });
}));

export default router;
