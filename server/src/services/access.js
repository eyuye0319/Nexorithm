// Object-level authorization and need-to-know data shaping.
// Every route that touches incident data goes through these functions; React-side hiding is cosmetic only.
import { prisma } from '../lib/prisma.js';
import { notFound } from '../lib/errors.js';
import { DEPT_BY_ROLE } from '../middleware/auth.js';
import { audit } from './audit.js';

const CONSENT_FIELD = {
  LEGAL: 'consentShareLegal',
  HEALTHCARE: 'consentShareHealthcare',
  PSYCHOLOGICAL: 'consentSharePsych',
};

export const NEED_FIELD = {
  LEGAL: 'needsLegal',
  HEALTHCARE: 'needsHealthcare',
  PSYCHOLOGICAL: 'needsPsychological',
};

/** Department-specific note tables — physically separate to keep sensitive boundaries. */
export function noteModelFor(department) {
  return {
    LEGAL: prisma.legalCaseNote,
    HEALTHCARE: prisma.healthcareCaseNote,
    PSYCHOLOGICAL: prisma.psychologicalCaseNote,
  }[department];
}

export function departmentOf(user) {
  return DEPT_BY_ROLE[user?.role] ?? null;
}

/**
 * Returns the assignment that authorises a department admin to see an incident, or null.
 * Admins only see cases assigned to THEM personally (not every case in their department).
 */
export async function findOwnAssignment(user, incidentId) {
  const department = departmentOf(user);
  if (!department) return null;
  return prisma.caseAssignment.findFirst({
    where: { incidentId, department, assignedAdminId: user.id },
  });
}

/**
 * Loads an incident the current user may access. Unauthorised access is audited and
 * answered with 404 (not 403) so that case existence is not disclosed.
 */
export async function authoriseIncident(req, incidentId, { purpose = 'view' } = {}) {
  const user = req.user;
  const deny = async (reason) => {
    await audit(req, { action: 'incident.access_denied', entityType: 'incident', entityId: incidentId, success: false, context: { reason, purpose } });
    throw notFound('incident_not_found');
  };
  if (!/^[0-9a-f-]{36}$/i.test(incidentId)) throw notFound('incident_not_found');

  const incident = await prisma.incident.findUnique({ where: { id: incidentId }, include: { consent: true } });
  if (!incident) throw notFound('incident_not_found');

  if (user.role === 'SUPER_ADMIN') return { incident, scope: 'coordinator' };
  if (user.role === 'SURVIVOR') {
    if (incident.reporterId === user.id) return { incident, scope: 'survivor' };
    return deny('not_reporter');
  }
  const assignment = await findOwnAssignment(user, incidentId);
  if (!assignment) return deny('not_assigned');
  return { incident, scope: 'department', assignment };
}

/** Department view: only what that department needs, never identity or GPS. */
export function departmentIncidentView(incident, assignment) {
  const consented = Boolean(incident.consent?.[CONSENT_FIELD[assignment.department]]);
  return {
    id: incident.id,
    referenceNumber: incident.referenceNumber,
    type: incident.type,
    category: incident.category,
    incidentDate: incident.incidentDate,
    status: incident.status,
    createdAt: incident.createdAt,
    language: incident.language,
    // Full narrative only if the survivor consented to share with this department.
    description: consented ? incident.description : null,
    platform: consented ? incident.platform : null,
    locationText: consented && assignment.department === 'LEGAL' ? incident.locationText : null,
    survivorConsentedToShare: consented,
    assignment: {
      id: assignment.id,
      department: assignment.department,
      status: assignment.status,
      sharedSummary: assignment.sharedSummary,
      evidenceAccess: assignment.evidenceAccess && consented,
      evidencePurpose: assignment.evidenceAccess ? assignment.evidencePurpose : null,
      createdAt: assignment.createdAt,
      updatedAt: assignment.updatedAt,
    },
  };
}

/** Survivor view: own report, department statuses — no internal notes, summaries or admin identities. */
export function survivorIncidentView(incident, assignments = [], events = []) {
  return {
    id: incident.id,
    referenceNumber: incident.referenceNumber,
    type: incident.type,
    category: incident.category,
    incidentDate: incident.incidentDate,
    status: incident.status,
    createdAt: incident.createdAt,
    updatedAt: incident.updatedAt,
    needs: {
      LEGAL: incident.needsLegal,
      HEALTHCARE: incident.needsHealthcare,
      PSYCHOLOGICAL: incident.needsPsychological,
      PROTECTION: incident.needsProtection,
    },
    departments: assignments.map((a) => ({ department: a.department, status: a.status, updatedAt: a.updatedAt })),
    timeline: events.map((e) => ({ entityType: e.entityType, toStatus: e.toStatus, createdAt: e.createdAt, department: e.department ?? undefined })),
  };
}

/** Can this user view this evidence item? Returns the reason string if allowed, else null. */
export async function canViewEvidence(user, evidence) {
  if (user.role === 'SUPER_ADMIN') return 'coordinator_review';
  const dept = departmentOf(user);
  if (!dept) return null;
  const assignment = await prisma.caseAssignment.findFirst({
    where: { incidentId: evidence.incidentId, department: dept, assignedAdminId: user.id, evidenceAccess: true },
    include: { incident: { include: { consent: true } } },
  });
  if (!assignment) return null;
  if (!assignment.incident.consent?.[CONSENT_FIELD[dept]]) return null;
  return `department_grant:${assignment.evidencePurpose ?? ''}`;
}
