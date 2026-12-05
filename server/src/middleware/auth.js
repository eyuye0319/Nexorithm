// Authentication: JWT in an httpOnly cookie, bound to a server-side session row that can be revoked.
// The role is ALWAYS loaded from the database — never trusted from the token or the client.
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma.js';
import { config } from '../config/env.js';
import { unauthorized, forbidden } from '../lib/errors.js';
import { audit } from '../services/audit.js';

export const SESSION_COOKIE = 'sh_session';

export function cookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'strict',
    path: '/',
    maxAge: maxAgeMs,
  };
}

export function signSession(sessionId, userId) {
  return jwt.sign({ sid: sessionId, sub: userId }, config.jwtSecret, {
    expiresIn: `${config.sessionTtlHours}h`,
    issuer: 'safeher',
    audience: 'safeher-web',
  });
}

async function resolveUser(req) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { issuer: 'safeher', audience: 'safeher-web' });
  } catch {
    return null;
  }
  const session = await prisma.session.findUnique({
    where: { id: payload.sid },
    include: { user: { include: { adminProfile: true, survivorProfile: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
  if (session.userId !== payload.sub) return null;
  if (session.user.status !== 'ACTIVE') return null;
  return { user: session.user, sessionId: session.id };
}

/** Attaches req.user if a valid session exists; never fails. */
export async function optionalAuth(req, _res, next) {
  try {
    const r = await resolveUser(req);
    if (r) {
      req.user = r.user;
      req.sessionId = r.sessionId;
    }
    next();
  } catch (e) {
    next(e);
  }
}

export async function requireAuth(req, _res, next) {
  try {
    const r = await resolveUser(req);
    if (!r) return next(unauthorized('not_authenticated'));
    req.user = r.user;
    req.sessionId = r.sessionId;
    next();
  } catch (e) {
    next(e);
  }
}

export const ADMIN_ROLES = ['SUPER_ADMIN', 'LEGAL_ADMIN', 'MEDICAL_ADMIN', 'PSYCH_ADMIN'];
export const DEPT_BY_ROLE = { LEGAL_ADMIN: 'LEGAL', MEDICAL_ADMIN: 'HEALTHCARE', PSYCH_ADMIN: 'PSYCHOLOGICAL' };
export const ROLE_BY_DEPT = { LEGAL: 'LEGAL_ADMIN', HEALTHCARE: 'MEDICAL_ADMIN', PSYCHOLOGICAL: 'PSYCH_ADMIN' };

/** Role gate. Logs denied attempts to the audit trail. */
export function requireRole(...roles) {
  return async (req, _res, next) => {
    if (!req.user) return next(unauthorized('not_authenticated'));
    if (!roles.includes(req.user.role)) {
      await audit(req, {
        action: 'access.denied',
        success: false,
        context: { required: roles, path: req.originalUrl, method: req.method },
      });
      return next(forbidden('insufficient_role'));
    }
    next();
  };
}
