import { prisma } from '../lib/prisma.js';

export const ONLINE_CATEGORIES = [
  'cyberbullying', 'online_sexual_harassment', 'threats', 'blackmail', 'image_abuse',
  'stalking', 'impersonation', 'digital_intimidation', 'other',
];
export const PHYSICAL_CATEGORIES = [
  'sexual_harassment', 'sexual_assault', 'physical_assault', 'domestic_violence',
  'stalking', 'threats', 'forced_marriage', 'fgm', 'other',
];

export async function recordStatus({ entityType, entityId, incidentId, fromStatus, toStatus, actorId, tx = prisma }) {
  return tx.statusEvent.create({ data: { entityType, entityId, incidentId, fromStatus: fromStatus ?? null, toStatus, actorId: actorId ?? null } });
}

/** Survivor-safe timeline: status transitions only, with department attached for assignments. */
export async function survivorTimeline(incidentId) {
  const [events, assignments] = await Promise.all([
    prisma.statusEvent.findMany({ where: { incidentId, entityType: { in: ['incident', 'assignment'] } }, orderBy: { createdAt: 'asc' } }),
    prisma.caseAssignment.findMany({ where: { incidentId }, select: { id: true, department: true } }),
  ]);
  const deptById = Object.fromEntries(assignments.map((a) => [a.id, a.department]));
  return events.map((e) => ({ ...e, department: e.entityType === 'assignment' ? deptById[e.entityId] : undefined }));
}

/** Get or create the conversation for a channel. */
export async function getConversation(type, incidentId, assignmentId = null) {
  const existing = await prisma.conversation.findFirst({ where: { type, incidentId, assignmentId } });
  if (existing) return existing;
  return prisma.conversation.create({ data: { type, incidentId, assignmentId } });
}

export function serialiseMessage(m, viewerRole) {
  // Admin identities are not revealed to survivors — only the role label.
  return {
    id: m.id,
    body: m.body,
    senderRole: m.senderRole,
    mine: undefined,
    isInfoRequest: m.isInfoRequest,
    createdAt: m.createdAt,
    readAt: m.readAt,
    ...(viewerRole && viewerRole !== 'SURVIVOR' ? { senderId: m.senderId } : {}),
  };
}
