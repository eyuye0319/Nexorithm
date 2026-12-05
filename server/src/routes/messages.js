// Secure messaging. Two channels:
//   * incident/:id    — survivor (own report) <-> Super Admin
//   * assignment/:id  — department admin (own assignment) <-> Super Admin
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { ah, notFound } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authoriseIncident, departmentOf } from '../services/access.js';
import { getConversation, serialiseMessage } from '../services/cases.js';
import { notifySurvivor, notifySuperAdmins, notifyUser } from '../services/notifications.js';
import { audit } from '../services/audit.js';

const router = Router();
router.use(requireAuth);

const bodySchema = z.object({ body: z.string().trim().min(1).max(4000), isInfoRequest: z.boolean().default(false) });

async function authoriseSurvivorChannel(req) {
  if (!['SURVIVOR', 'SUPER_ADMIN'].includes(req.user.role)) {
    await audit(req, { action: 'message.access_denied', entityType: 'incident', entityId: req.params.id, success: false });
    throw notFound('incident_not_found');
  }
  return authoriseIncident(req, req.params.id, { purpose: 'messages' });
}

router.get('/incident/:id', ah(async (req, res) => {
  const { incident } = await authoriseSurvivorChannel(req);
  const conv = await getConversation('SURVIVOR_SUPPORT', incident.id);
  const messages = await prisma.message.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: 'asc' } });
  // Mark the other side's messages as read.
  const otherSide = req.user.role === 'SURVIVOR' ? { not: 'SURVIVOR' } : 'SURVIVOR';
  await prisma.message.updateMany({ where: { conversationId: conv.id, readAt: null, senderRole: otherSide }, data: { readAt: new Date() } });
  if (req.user.role === 'SUPER_ADMIN') await audit(req, { action: 'message.read', entityType: 'incident', entityId: incident.id, context: { channel: 'survivor' } });
  res.json({ messages: messages.map((m) => ({ ...serialiseMessage(m, req.user.role), mine: m.senderId === req.user.id })) });
}));

router.post('/incident/:id', validate(bodySchema), ah(async (req, res) => {
  const { incident } = await authoriseSurvivorChannel(req);
  const conv = await getConversation('SURVIVOR_SUPPORT', incident.id);
  const isAdmin = req.user.role === 'SUPER_ADMIN';
  const msg = await prisma.message.create({
    data: { conversationId: conv.id, senderId: req.user.id, senderRole: req.user.role, body: req.body.body, isInfoRequest: isAdmin && req.body.isInfoRequest },
  });
  if (isAdmin) await notifySurvivor(incident, req.body.isInfoRequest ? 'info_requested' : 'admin_message');
  else await notifySuperAdmins('survivor_message', { ref: incident.referenceNumber }, `/admin/cases/${incident.id}`);
  await audit(req, { action: 'message.sent', entityType: 'incident', entityId: incident.id, context: { channel: 'survivor' } });
  res.status(201).json({ message: { ...serialiseMessage(msg, req.user.role), mine: true } });
}));

async function authoriseAssignmentChannel(req) {
  const id = req.params.id;
  const assignment = /^[0-9a-f-]{36}$/i.test(id)
    ? await prisma.caseAssignment.findUnique({ where: { id }, include: { incident: { select: { referenceNumber: true } } } })
    : null;
  const allowed = assignment && (
    req.user.role === 'SUPER_ADMIN' ||
    (departmentOf(req.user) === assignment.department && assignment.assignedAdminId === req.user.id)
  );
  if (!allowed) {
    await audit(req, { action: 'message.access_denied', entityType: 'assignment', entityId: id, success: false });
    throw notFound('assignment_not_found');
  }
  return assignment;
}

router.get('/assignment/:id', ah(async (req, res) => {
  const a = await authoriseAssignmentChannel(req);
  const conv = await getConversation('DEPARTMENT', a.incidentId, a.id);
  const messages = await prisma.message.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: 'asc' } });
  await prisma.message.updateMany({ where: { conversationId: conv.id, readAt: null, NOT: { senderId: req.user.id } }, data: { readAt: new Date() } });
  res.json({ messages: messages.map((m) => ({ ...serialiseMessage(m, req.user.role), mine: m.senderId === req.user.id })) });
}));

router.post('/assignment/:id', validate(bodySchema), ah(async (req, res) => {
  const a = await authoriseAssignmentChannel(req);
  const conv = await getConversation('DEPARTMENT', a.incidentId, a.id);
  const msg = await prisma.message.create({
    data: { conversationId: conv.id, senderId: req.user.id, senderRole: req.user.role, body: req.body.body, isInfoRequest: req.body.isInfoRequest },
  });
  const params = { ref: a.incident.referenceNumber, department: a.department };
  if (req.user.role === 'SUPER_ADMIN') {
    if (a.assignedAdminId) await notifyUser(a.assignedAdminId, 'coordinator_message', params, `/department/cases/${a.incidentId}`);
  } else {
    await notifySuperAdmins(req.body.isInfoRequest ? 'department_info_request' : 'department_message', params, `/admin/cases/${a.incidentId}`);
  }
  await audit(req, { action: 'message.sent', entityType: 'assignment', entityId: a.id, context: { channel: 'department', infoRequest: req.body.isInfoRequest } });
  res.status(201).json({ message: { ...serialiseMessage(msg, req.user.role), mine: true } });
}));

export default router;
