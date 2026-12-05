// Super Admin case coordination. The coordinator sees identity/contact and voluntarily shared location
// (needed to coordinate), but NOT the departments' clinical/legal notes (least privilege).
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { ah, badRequest, notFound } from '../../lib/errors.js';
import { requireRole, ROLE_BY_DEPT } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { NEED_FIELD } from '../../services/access.js';
import { recordStatus } from '../../services/cases.js';
import { notifySurvivor, notifyUser } from '../../services/notifications.js';
import { audit } from '../../services/audit.js';

const router = Router();
router.use(requireRole('SUPER_ADMIN'));

const listQuery = z.object({
  status: z.enum(['SUBMITTED', 'RECEIVED', 'UNDER_REVIEW', 'IN_PROGRESS', 'CLOSED']).optional(),
  type: z.enum(['ONLINE', 'PHYSICAL']).optional(),
  q: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

router.get('/cases', validate(listQuery, 'query'), ah(async (req, res) => {
  const { status, type, q, page } = req.validQuery;
  const where = {
    ...(status ? { status } : {}),
    ...(type ? { type } : {}),
    ...(q ? { referenceNumber: { contains: q.toUpperCase() } } : {}),
  };
  const take = 20;
  const [items, total] = await Promise.all([
    prisma.incident.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
      skip: (page - 1) * take,
      select: {
        id: true, referenceNumber: true, type: true, category: true, status: true, createdAt: true, isAnonymous: true,
        needsLegal: true, needsHealthcare: true, needsPsychological: true, needsProtection: true,
        assignments: { select: { department: true, status: true } },
        _count: { select: { evidence: true, emergencies: true } },
      },
    }),
    prisma.incident.count({ where }),
  ]);
  await audit(req, { action: 'case.list_viewed', context: { status, type, page } });
  res.json({ items, total, page, pageSize: take });
}));

router.get('/cases/:id', ah(async (req, res) => {
  const id = req.params.id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('incident_not_found');
  const inc = await prisma.incident.findUnique({
    where: { id },
    include: {
      contact: true,
      sharedLocation: true,
      consent: true,
      preferredCenter: { select: { id: true, name: true, isDemo: true } },
      evidence: { select: { id: true, mimeType: true, sizeBytes: true, createdAt: true, originalName: true } },
      assignments: { orderBy: { createdAt: 'asc' } },
      emergencies: { select: { id: true, referenceNumber: true, status: true, createdAt: true } },
      reporter: { select: { id: true, email: true, survivorProfile: { select: { displayName: true } } } },
    },
  });
  if (!inc) throw notFound('incident_not_found');

  const adminIds = inc.assignments.map((a) => a.assignedAdminId).filter(Boolean);
  const admins = await prisma.administratorProfile.findMany({ where: { userId: { in: adminIds } }, select: { userId: true, fullName: true } });
  const nameById = Object.fromEntries(admins.map((a) => [a.userId, a.fullName]));
  const timeline = await prisma.statusEvent.findMany({ where: { incidentId: id }, orderBy: { createdAt: 'asc' } });

  if (inc.status === 'SUBMITTED') {
    await prisma.incident.update({ where: { id }, data: { status: 'RECEIVED' } });
    await recordStatus({ entityType: 'incident', entityId: id, incidentId: id, fromStatus: 'SUBMITTED', toStatus: 'RECEIVED', actorId: req.user.id });
    await notifySurvivor(inc, 'report_received');
    inc.status = 'RECEIVED';
  }
  await audit(req, { action: 'case.viewed', entityType: 'incident', entityId: id, context: { includesContact: Boolean(inc.contact), includesLocation: Boolean(inc.sharedLocation) } });

  res.json({
    case: {
      ...inc,
      trackingCodeHash: undefined,
      assignments: inc.assignments.map((a) => ({ ...a, assignedAdminName: nameById[a.assignedAdminId] ?? null })),
      timeline,
    },
  });
}));

router.patch('/cases/:id/status', validate(z.object({ status: z.enum(['RECEIVED', 'UNDER_REVIEW', 'IN_PROGRESS', 'CLOSED']) })), ah(async (req, res) => {
  const inc = await prisma.incident.findUnique({ where: { id: req.params.id } });
  if (!inc) throw notFound('incident_not_found');
  const { status } = req.body;
  if (status === inc.status) return res.json({ ok: true });
  await prisma.incident.update({ where: { id: inc.id }, data: { status, closedAt: status === 'CLOSED' ? new Date() : null } });
  await recordStatus({ entityType: 'incident', entityId: inc.id, incidentId: inc.id, fromStatus: inc.status, toStatus: status, actorId: req.user.id });
  await notifySurvivor(inc, status === 'CLOSED' ? 'case_closed' : 'case_status_changed', { status });
  await audit(req, { action: 'case.status_changed', entityType: 'incident', entityId: inc.id, context: { from: inc.status, to: status } });
  res.json({ ok: true });
}));

/** Eligible administrators for a department (active, matching role). */
router.get('/departments/:department/admins', ah(async (req, res) => {
  const role = ROLE_BY_DEPT[req.params.department];
  if (!role) throw badRequest('invalid_department');
  const admins = await prisma.user.findMany({
    where: { role, status: 'ACTIVE' },
    select: { id: true, email: true, adminProfile: { select: { fullName: true, title: true } } },
  });
  res.json({ admins: admins.map((a) => ({ id: a.id, email: a.email, fullName: a.adminProfile?.fullName, title: a.adminProfile?.title })) });
}));

const assignSchema = z.object({
  department: z.enum(['LEGAL', 'HEALTHCARE', 'PSYCHOLOGICAL']),
  assignedAdminId: z.string().uuid(),
  sharedSummary: z.string().trim().min(10, 'Write a need-to-know summary for the department').max(3000),
  evidenceAccess: z.boolean().default(false),
  evidencePurpose: z.string().trim().max(500).optional().or(z.literal('')),
}).refine((d) => !d.evidenceAccess || (d.evidencePurpose && d.evidencePurpose.length >= 10), {
  path: ['evidencePurpose'], message: 'A documented purpose (10+ characters) is required to grant evidence access',
});

async function validateAssignee(department, adminId) {
  const admin = await prisma.user.findUnique({ where: { id: adminId } });
  if (!admin || admin.role !== ROLE_BY_DEPT[department] || admin.status !== 'ACTIVE') {
    throw badRequest('invalid_assignee', 'The selected administrator does not belong to this department or is inactive.');
  }
  return admin;
}

const CONSENT_FIELD = { LEGAL: 'consentShareLegal', HEALTHCARE: 'consentShareHealthcare', PSYCHOLOGICAL: 'consentSharePsych' };

router.post('/cases/:id/assignments', validate(assignSchema), ah(async (req, res) => {
  const d = req.body;
  const inc = await prisma.incident.findUnique({ where: { id: req.params.id }, include: { consent: true } });
  if (!inc) throw notFound('incident_not_found');
  // Assignment must follow the survivor's chosen needs — never auto-assign all departments.
  if (!inc[NEED_FIELD[d.department]]) {
    await audit(req, { action: 'case.assign_rejected', entityType: 'incident', entityId: inc.id, success: false, context: { department: d.department, reason: 'not_requested_by_survivor' } });
    throw badRequest('support_not_requested', 'The survivor did not request this type of support.');
  }
  if (d.evidenceAccess && !inc.consent?.[CONSENT_FIELD[d.department]]) {
    throw badRequest('no_consent_for_evidence', 'The survivor has not consented to share details with this department.');
  }
  await validateAssignee(d.department, d.assignedAdminId);
  const existing = await prisma.caseAssignment.findUnique({ where: { incidentId_department: { incidentId: inc.id, department: d.department } } });
  if (existing) throw badRequest('already_assigned', 'This department is already assigned. Use reassignment instead.');

  const a = await prisma.caseAssignment.create({
    data: {
      incidentId: inc.id,
      department: d.department,
      assignedAdminId: d.assignedAdminId,
      assignedById: req.user.id,
      status: 'ASSIGNED',
      sharedSummary: d.sharedSummary,
      evidenceAccess: d.evidenceAccess,
      evidencePurpose: d.evidenceAccess ? d.evidencePurpose : null,
    },
  });
  await recordStatus({ entityType: 'assignment', entityId: a.id, incidentId: inc.id, toStatus: 'ASSIGNED', actorId: req.user.id });
  if (['SUBMITTED', 'RECEIVED', 'UNDER_REVIEW'].includes(inc.status)) {
    await prisma.incident.update({ where: { id: inc.id }, data: { status: 'IN_PROGRESS' } });
    await recordStatus({ entityType: 'incident', entityId: inc.id, incidentId: inc.id, fromStatus: inc.status, toStatus: 'IN_PROGRESS', actorId: req.user.id });
  }
  await notifySurvivor(inc, 'case_assigned', { department: d.department });
  await notifyUser(d.assignedAdminId, 'new_assignment', { ref: inc.referenceNumber, department: d.department }, `/department/cases/${inc.id}`);
  await audit(req, {
    action: 'case.assigned', entityType: 'incident', entityId: inc.id,
    context: { assignmentId: a.id, department: d.department, assignee: d.assignedAdminId, evidenceAccess: d.evidenceAccess, evidencePurpose: d.evidencePurpose || null },
  });
  res.status(201).json({ assignment: a });
}));

const updateAssignSchema = z.object({
  assignedAdminId: z.string().uuid().optional(),
  sharedSummary: z.string().trim().min(10).max(3000).optional(),
  evidenceAccess: z.boolean().optional(),
  evidencePurpose: z.string().trim().max(500).optional().or(z.literal('')),
});

router.patch('/assignments/:id', validate(updateAssignSchema), ah(async (req, res) => {
  const a = await prisma.caseAssignment.findUnique({ where: { id: req.params.id }, include: { incident: { include: { consent: true } } } });
  if (!a) throw notFound('assignment_not_found');
  const d = req.body;
  if (d.assignedAdminId) await validateAssignee(a.department, d.assignedAdminId);
  const grant = d.evidenceAccess ?? a.evidenceAccess;
  const purpose = d.evidencePurpose !== undefined ? d.evidencePurpose : a.evidencePurpose;
  if (grant && (!purpose || purpose.length < 10)) throw badRequest('evidence_purpose_required');
  if (grant && !a.incident.consent?.[CONSENT_FIELD[a.department]]) throw badRequest('no_consent_for_evidence');

  const updated = await prisma.caseAssignment.update({
    where: { id: a.id },
    data: {
      assignedAdminId: d.assignedAdminId ?? a.assignedAdminId,
      sharedSummary: d.sharedSummary ?? a.sharedSummary,
      evidenceAccess: grant,
      evidencePurpose: grant ? purpose : null,
    },
  });
  if (d.assignedAdminId && d.assignedAdminId !== a.assignedAdminId) {
    await notifyUser(d.assignedAdminId, 'new_assignment', { ref: a.incident.referenceNumber, department: a.department }, `/department/cases/${a.incidentId}`);
  }
  await audit(req, {
    action: 'case.assignment_updated', entityType: 'assignment', entityId: a.id,
    context: {
      reassigned: Boolean(d.assignedAdminId && d.assignedAdminId !== a.assignedAdminId),
      evidenceAccess: { from: a.evidenceAccess, to: grant },
      purpose: grant ? purpose : null,
    },
  });
  res.json({ assignment: updated });
}));

export default router;
