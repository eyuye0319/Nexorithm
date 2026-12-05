// Evidence access. There is deliberately NO download/export endpoint.
// Viewing = (1) authorised + audited request for a 60-second single-use token,
//           (2) inline stream with no-store caching and a restrictive CSP.
// NOTE: no web app can prevent screenshots or photos of a screen; these controls reduce casual
// copying and make every access attributable through the audit log.
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { ah, notFound, unauthorized } from '../lib/errors.js';
import { requireAuth, optionalAuth, ADMIN_ROLES, requireRole } from '../middleware/auth.js';
import { canViewEvidence, authoriseIncident } from '../services/access.js';
import { issueViewToken, verifyViewToken, readEvidence } from '../services/evidenceStorage.js';
import { audit } from '../services/audit.js';

const router = Router();
const usedTokens = new Map(); // jti(iat+eid+uid) -> expiry; single-use enforcement (per instance)

function sweep() {
  const now = Date.now();
  for (const [k, exp] of usedTokens) if (exp < now) usedTokens.delete(k);
}

/** List evidence metadata for an incident the admin is authorised to see evidence for. */
router.get('/incident/:incidentId', requireAuth, requireRole(...ADMIN_ROLES), ah(async (req, res) => {
  const { incident, scope, assignment } = await authoriseIncident(req, req.params.incidentId, { purpose: 'evidence_list' });
  if (scope === 'department' && !assignment.evidenceAccess) return res.json({ evidence: [], access: 'not_granted' });
  const items = await prisma.incidentEvidence.findMany({
    where: { incidentId: incident.id },
    select: { id: true, mimeType: true, sizeBytes: true, createdAt: true, originalName: true },
    orderBy: { createdAt: 'asc' },
  });
  if (scope === 'department') {
    const allowed = await canViewEvidence(req.user, { incidentId: incident.id });
    if (!allowed) return res.json({ evidence: [], access: 'not_granted' });
  }
  res.json({ evidence: items, access: 'granted' });
}));

router.post('/:id/view-token', requireAuth, requireRole(...ADMIN_ROLES), ah(async (req, res) => {
  const ev = /^[0-9a-f-]{36}$/i.test(req.params.id) ? await prisma.incidentEvidence.findUnique({ where: { id: req.params.id } }) : null;
  const reason = ev ? await canViewEvidence(req.user, ev) : null;
  if (!reason) {
    await audit(req, { action: 'evidence.access_denied', entityType: 'evidence', entityId: req.params.id, success: false });
    throw notFound('evidence_not_found');
  }
  await audit(req, { action: 'evidence.view_token_issued', entityType: 'evidence', entityId: ev.id, context: { incidentId: ev.incidentId, reason } });
  res.json({ token: issueViewToken({ evidenceId: ev.id, userId: req.user.id, sessionId: req.sessionId }), expiresInSeconds: 60, mimeType: ev.mimeType });
}));

router.get('/view/:token', optionalAuth, ah(async (req, res) => {
  sweep();
  let p;
  try {
    p = verifyViewToken(req.params.token);
  } catch {
    throw unauthorized('evidence_token_invalid');
  }
  const jti = `${p.iat}:${p.eid}:${p.uid}`;
  // Token must be used by the same logged-in user/session that requested it, and only once.
  if (!req.user || req.user.id !== p.uid || req.sessionId !== p.sid || usedTokens.has(jti)) {
    await audit(req, { action: 'evidence.access_denied', entityType: 'evidence', entityId: p.eid, success: false, context: { reason: 'token_binding' } });
    throw unauthorized('evidence_token_invalid');
  }
  usedTokens.set(jti, p.exp * 1000);
  const ev = await prisma.incidentEvidence.findUnique({ where: { id: p.eid } });
  if (!ev || !(await canViewEvidence(req.user, ev))) throw notFound('evidence_not_found');
  const data = await readEvidence(ev);
  await audit(req, { action: 'evidence.viewed', entityType: 'evidence', entityId: ev.id, context: { incidentId: ev.incidentId } });
  res.set({
    'Content-Type': ev.mimeType,
    'Content-Length': data.length,
    'Content-Disposition': 'inline',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private, max-age=0',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(data);
}));

export default router;
