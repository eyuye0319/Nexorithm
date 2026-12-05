// In-app notifications. Only a type key + non-sensitive params (e.g. reference number) are stored;
// the client renders translated text. No GBV details ever appear in a notification.
import { prisma } from '../lib/prisma.js';

/** Notify the survivor of an incident (account holder and/or anonymous tracking inbox). */
export async function notifySurvivor(incident, type, params = {}) {
  const base = { type, params: { ref: incident.referenceNumber, ...params }, link: '/track' };
  await prisma.notification.create({
    data: {
      ...base,
      userId: incident.reporterId ?? null,
      incidentId: incident.id,
      link: incident.reporterId ? `/dashboard` : '/track',
    },
  });
}

export async function notifyUser(userId, type, params = {}, link = null) {
  await prisma.notification.create({ data: { userId, type, params, link } });
}

/** Notify every active Super Admin. */
export async function notifySuperAdmins(type, params = {}, link = null) {
  const admins = await prisma.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } });
  if (!admins.length) return;
  await prisma.notification.createMany({
    data: admins.map((a) => ({ userId: a.id, audience: 'super_admins', type, params, link })),
  });
}
