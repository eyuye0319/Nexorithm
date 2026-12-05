import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { ah, notFound } from '../../lib/errors.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { recordStatus } from '../../services/cases.js';
import { notifyUser, notifySurvivor } from '../../services/notifications.js';
import { audit } from '../../services/audit.js';

const router = Router();
router.use(requireRole('SUPER_ADMIN'));

router.get('/emergencies', ah(async (_req, res) => {
  const list = await prisma.emergencyRequest.findMany({
    orderBy: [{ createdAt: 'desc' }],
    take: 100,
    select: { id: true, referenceNumber: true, assistanceType: true, status: true, createdAt: true, updatedAt: true, assignedTeam: true, latitude: true },
  });
  res.json({ emergencies: list.map(({ latitude, ...e }) => ({ ...e, locationShared: latitude != null })) });
}));

router.get('/emergencies/:id', ah(async (req, res) => {
  const e = /^[0-9a-f-]{36}$/i.test(req.params.id) ? await prisma.emergencyRequest.findUnique({ where: { id: req.params.id } }) : null;
  if (!e) throw notFound();
  if (e.status === 'SUBMITTED') {
    await prisma.emergencyRequest.update({ where: { id: e.id }, data: { status: 'RECEIVED' } });
    await recordStatus({ entityType: 'emergency', entityId: e.id, incidentId: e.incidentId, fromStatus: 'SUBMITTED', toStatus: 'RECEIVED', actorId: req.user.id });
    if (e.userId) await notifyUser(e.userId, 'emergency_received', { ref: e.referenceNumber }, '/dashboard');
    e.status = 'RECEIVED';
  }
  const history = await prisma.statusEvent.findMany({ where: { entityType: 'emergency', entityId: e.id }, orderBy: { createdAt: 'asc' } });
  // Location viewing is audited explicitly.
  await audit(req, { action: e.latitude != null ? 'emergency.location_viewed' : 'emergency.viewed', entityType: 'emergency', entityId: e.id });
  res.json({ emergency: { ...e, trackingCodeHash: undefined }, history });
}));

router.patch('/emergencies/:id', validate(z.object({
  status: z.enum(['RECEIVED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  assignedTeam: z.string().trim().max(120).optional(),
  coordinatorNote: z.string().trim().max(2000).optional(),
  survivorUpdate: z.string().trim().max(1000).optional(),
})), ah(async (req, res) => {
  const e = await prisma.emergencyRequest.findUnique({ where: { id: req.params.id } });
  if (!e) throw notFound();
  const d = req.body;
  const updated = await prisma.emergencyRequest.update({
    where: { id: e.id },
    data: { ...d, ...(d.assignedTeam ? { assignedById: req.user.id } : {}) },
  });
  if (d.status && d.status !== e.status) {
    await recordStatus({ entityType: 'emergency', entityId: e.id, incidentId: e.incidentId, fromStatus: e.status, toStatus: d.status, actorId: req.user.id });
    const type = d.status === 'ASSIGNED' ? 'emergency_assigned' : 'emergency_status_changed';
    if (e.userId) await notifyUser(e.userId, type, { ref: e.referenceNumber, status: d.status }, '/dashboard');
    if (e.incidentId) {
      const inc = await prisma.incident.findUnique({ where: { id: e.incidentId } });
      if (inc && !inc.reporterId) await notifySurvivor(inc, type, { emergencyRef: e.referenceNumber, status: d.status });
    }
  }
  await audit(req, { action: 'emergency.updated', entityType: 'emergency', entityId: e.id, context: { from: e.status, to: d.status ?? e.status, assignedTeam: d.assignedTeam } });
  res.json({ emergency: { ...updated, trackingCodeHash: undefined } });
}));

export default router;
