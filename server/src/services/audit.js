// Append-only audit trail. Writes never throw into the request path (but failures are logged).
import { prisma } from '../lib/prisma.js';

export async function audit(req, { action, entityType, entityId, success = true, context = {}, actor }) {
  const u = actor || req?.user;
  try {
    await prisma.auditLog.create({
      data: {
        actorId: u?.id ?? null,
        actorRole: u?.role ?? (req?.trackingAuth ? 'ANONYMOUS_REPORTER' : null),
        action,
        entityType: entityType ?? null,
        entityId: entityId ?? null,
        success,
        context,
        ip: req?.ip ?? null,
        userAgent: req?.get?.('user-agent')?.slice(0, 300) ?? null,
      },
    });
  } catch (e) {
    console.error('[audit] failed to write audit log', action, e.message);
  }
}
