// Department administrators (Legal / Healthcare / Psychological).
// Every query is scoped to (department of the caller) AND (assignedAdminId = caller).
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { ah, badRequest, notFound } from '../lib/errors.js';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authoriseIncident, departmentIncidentView, departmentOf, noteModelFor } from '../services/access.js';
import { recordStatus } from '../services/cases.js';
import { notifySurvivor, notifySuperAdmins } from '../services/notifications.js';
import { audit } from '../services/audit.js';

const router = Router();
router.use(requireRole('LEGAL_ADMIN', 'MEDICAL_ADMIN', 'PSYCH_ADMIN'));

// Allowed status flows per department (Legal has an explicit review stage).
const FLOWS = {
  LEGAL: ['ASSIGNED', 'UNDER_REVIEW', 'IN_PROGRESS', 'COMPLETED'],
  HEALTHCARE: ['ASSIGNED', 'IN_PROGRESS', 'COMPLETED'],
  PSYCHOLOGICAL: ['ASSIGNED', 'IN_PROGRESS', 'COMPLETED'],
};

router.get('/stats', ah(async (req, res) => {
  const where = { department: departmentOf(req.user), assignedAdminId: req.user.id };
  const groups = await prisma.caseAssignment.groupBy({ by: ['status'], where, _count: true });
  res.json({ department: where.department, byStatus: Object.fromEntries(groups.map((g) => [g.status, g._count])) });
}));

router.get('/cases', ah(async (req, res) => {
  const assignments = await prisma.caseAssignment.findMany({
    where: { department: departmentOf(req.user), assignedAdminId: req.user.id },
    orderBy: { updatedAt: 'desc' },
    include: { incident: { include: { consent: true } } },
  });
  await audit(req, { action: 'case.list_viewed', context: { department: departmentOf(req.user) } });
  res.json({ cases: assignments.map((a) => departmentIncidentView(a.incident, a)) });
}));

router.get('/cases/:incidentId', ah(async (req, res) => {
  const { incident, assignment } = await authoriseIncident(req, req.params.incidentId, { purpose: 'department_view' });
  const notes = await noteModelFor(assignment.department).findMany({ where: { assignmentId: assignment.id }, orderBy: { createdAt: 'asc' } });
  const authors = await prisma.administratorProfile.findMany({ where: { userId: { in: [...new Set(notes.map((n) => n.authorId))] } }, select: { userId: true, fullName: true } });
  const nameById = Object.fromEntries(authors.map((a) => [a.userId, a.fullName]));
  const history = await prisma.statusEvent.findMany({ where: { entityType: 'assignment', entityId: assignment.id }, orderBy: { createdAt: 'asc' } });
  await audit(req, { action: 'case.viewed', entityType: 'incident', entityId: incident.id, context: { department: assignment.department } });
  res.json({
    case: departmentIncidentView(incident, assignment),
    notes: notes.map((n) => ({ id: n.id, content: n.content, createdAt: n.createdAt, author: nameById[n.authorId] ?? null })),
    history,
    allowedStatuses: FLOWS[assignment.department],
  });
}));

async function ownAssignment(req) {
  const id = req.params.id;
  const a = /^[0-9a-f-]{36}$/i.test(id) ? await prisma.caseAssignment.findUnique({ where: { id }, include: { incident: true } }) : null;
  if (!a || a.department !== departmentOf(req.user) || a.assignedAdminId !== req.user.id) {
    await audit(req, { action: 'assignment.access_denied', entityType: 'assignment', entityId: id, success: false });
    throw notFound('assignment_not_found');
  }
  return a;
}

router.post('/assignments/:id/notes', validate(z.object({ content: z.string().trim().min(2).max(5000) })), ah(async (req, res) => {
  const a = await ownAssignment(req);
  const note = await noteModelFor(a.department).create({ data: { assignmentId: a.id, authorId: req.user.id, content: req.body.content } });
  await audit(req, { action: 'case.note_added', entityType: 'assignment', entityId: a.id, context: { department: a.department } });
  res.status(201).json({ note: { id: note.id, content: note.content, createdAt: note.createdAt, author: req.user.adminProfile?.fullName ?? null } });
}));

router.patch('/assignments/:id/status', validate(z.object({ status: z.enum(['ASSIGNED', 'UNDER_REVIEW', 'IN_PROGRESS', 'COMPLETED']) })), ah(async (req, res) => {
  const a = await ownAssignment(req);
  const { status } = req.body;
  if (!FLOWS[a.department].includes(status)) throw badRequest('invalid_status_for_department');
  if (status === a.status) return res.json({ ok: true });
  await prisma.caseAssignment.update({ where: { id: a.id }, data: { status, completedAt: status === 'COMPLETED' ? new Date() : null } });
  await recordStatus({ entityType: 'assignment', entityId: a.id, incidentId: a.incidentId, fromStatus: a.status, toStatus: status, actorId: req.user.id });
  await notifySurvivor(a.incident, 'department_status_changed', { department: a.department, status });
  await notifySuperAdmins('department_status_changed', { ref: a.incident.referenceNumber, department: a.department, status }, `/admin/cases/${a.incidentId}`);
  await audit(req, { action: 'case.department_status_changed', entityType: 'assignment', entityId: a.id, context: { from: a.status, to: status, department: a.department } });
  res.json({ ok: true });
}));

export default router;
