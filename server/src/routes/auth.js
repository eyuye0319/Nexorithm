import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { config } from '../config/env.js';
import { ah, badRequest, unauthorized } from '../lib/errors.js';
import { randomCode, hmac, safeEqualHex, normaliseCode, randomToken } from '../lib/crypto.js';
import { sendMail } from '../lib/mailer.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, signSession, cookieOptions, SESSION_COOKIE } from '../middleware/auth.js';
import { authLimiter, codeLimiter } from '../middleware/rateLimits.js';
import { audit } from '../services/audit.js';

const router = Router();

export const ARGON_OPTS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
export const hashPassword = (pw) => argon2.hash(pw, ARGON_OPTS);
// Used when the email does not exist, so response timing does not reveal account existence.
const DUMMY_HASH_PROMISE = hashPassword('safeher-timing-equaliser-' + randomToken(8));

const email = z.string().trim().toLowerCase().email().max(254);
// Strong password policy (checked here; the client checklist only mirrors it).
export const password = z.string()
  .min(12, 'Password must be at least 12 characters')
  .max(128)
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[0-9]/, 'Password must include a number')
  .regex(/[^A-Za-z0-9\s]/, 'Password must include a special character (for example ! @ # $ % -)')
  .refine((v) => !/\s/.test(v), 'Password must not contain spaces');
const language = z.enum(['en', 'am', 'om', 'ti']);

export function serialiseUser(u) {
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    preferredLanguage: u.preferredLanguage,
    displayName: u.survivorProfile?.displayName ?? u.adminProfile?.fullName ?? null,
    department: u.adminProfile?.department ?? null,
    title: u.adminProfile?.title ?? null,
  };
}

// ─── Survivor registration (admins are created by the Super Admin, never here) ───
const registerSchema = z.object({
  email,
  password,
  displayName: z.string().trim().max(80).optional().or(z.literal('')),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  preferredLanguage: language.default('en'),
  acceptPrivacy: z.literal(true, { errorMap: () => ({ message: 'You must accept the privacy notice' }) }),
});

router.post('/register', authLimiter, validate(registerSchema), ah(async (req, res) => {
  const { email: em, password: pw, displayName, phone, preferredLanguage } = req.body;
  const existing = await prisma.user.findUnique({ where: { email: em } });
  if (existing) {
    // Enumeration-safe: same response; the real owner is informed by email.
    await sendMail({
      to: em,
      subject: 'Account notice',
      text: 'Someone tried to create an account with this email address. If this was you, simply sign in or reset your password. If not, you can ignore this message.',
    }).catch(() => {});
    return res.status(201).json({ ok: true });
  }
  const user = await prisma.user.create({
    data: {
      email: em,
      passwordHash: await hashPassword(pw),
      role: 'SURVIVOR',
      preferredLanguage,
      survivorProfile: {
        create: {
          displayName: displayName || null,
          phone: phone || null,
          termsAcceptedAt: new Date(),
          privacyVersion: config.privacyPolicyVersion,
        },
      },
    },
  });
  await audit(req, { action: 'auth.register', entityType: 'user', entityId: user.id, actor: user });
  res.status(201).json({ ok: true });
}));

// ─── Step 1: password → emailed 8-character code ───
const loginSchema = z.object({ email, password: z.string().min(1).max(128) });

router.post('/login', authLimiter, validate(loginSchema), ah(async (req, res) => {
  const { email: em, password: pw } = req.body;
  const user = await prisma.user.findUnique({ where: { email: em } });
  const generic = unauthorized('invalid_credentials', 'Email or password is incorrect.');

  if (!user) {
    await argon2.verify(await DUMMY_HASH_PROMISE, pw).catch(() => false);
    await audit(req, { action: 'auth.login_failed', success: false, context: { reason: 'unknown_email' } });
    throw generic;
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await audit(req, { action: 'auth.login_locked', entityType: 'user', entityId: user.id, success: false, actor: user });
    throw unauthorized('account_locked', 'Too many failed attempts. Please try again later or reset your password.');
  }
  const ok = await argon2.verify(user.passwordHash, pw).catch(() => false);
  if (!ok) {
    const count = user.failedLoginCount + 1;
    const lock = count >= config.maxFailedLogins;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: lock ? 0 : count,
        lockedUntil: lock ? new Date(Date.now() + config.lockoutMinutes * 60_000) : user.lockedUntil,
      },
    });
    await audit(req, { action: 'auth.login_failed', entityType: 'user', entityId: user.id, success: false, actor: user, context: { reason: 'bad_password', locked: lock } });
    throw generic;
  }
  if (user.status !== 'ACTIVE') {
    await audit(req, { action: 'auth.login_inactive', entityType: 'user', entityId: user.id, success: false, actor: user });
    throw unauthorized('account_inactive', 'This account is not active. Please contact the One-Stop Center coordinator.');
  }

  // Demo setting (development only, see config): the Super Admin signs in with the password alone.
  if (user.role === 'SUPER_ADMIN' && config.superAdminSkipCode) {
    const full = await prisma.user.findUnique({ where: { id: user.id }, include: { adminProfile: true, survivorProfile: true } });
    await startSession(req, res, full, { codeSkipped: true });
    return res.json({ user: serialiseUser(full) });
  }

  // Invalidate any earlier pending challenges, then issue a new single-use code.
  await prisma.loginChallenge.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
  const code = randomCode(8);
  const challenge = await prisma.loginChallenge.create({
    data: { userId: user.id, codeHash: hmac(code), expiresAt: new Date(Date.now() + config.loginCodeTtlMinutes * 60_000) },
  });
  // Neutral wording: an abuser who sees the inbox should not learn what the service is.
  await sendMail({
    to: user.email,
    subject: 'Your sign-in code',
    text: `Your sign-in code is: ${code}\n\nIt expires in ${config.loginCodeTtlMinutes} minutes and can be used once. If you did not try to sign in, you can ignore this message.`,
  });
  await audit(req, { action: 'auth.code_sent', entityType: 'user', entityId: user.id, actor: user });
  res.json({ challengeId: challenge.id, delivery: 'email', expiresInMinutes: config.loginCodeTtlMinutes });
}));

async function startSession(req, res, user, context) {
  const session = await prisma.session.create({
    data: {
      userId: user.id,
      userAgent: req.get('user-agent')?.slice(0, 300),
      expiresAt: new Date(Date.now() + config.sessionTtlHours * 3600_000),
    },
  });
  await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
  res.cookie(SESSION_COOKIE, signSession(session.id, user.id), cookieOptions(config.sessionTtlHours * 3600_000));
  await audit(req, { action: 'auth.login', entityType: 'user', entityId: user.id, actor: user, ...(context ? { context } : {}) });
}

// ─── Step 2: verify code → session cookie ───
const verifySchema = z.object({ challengeId: z.string().uuid(), code: z.string().min(8).max(12) });

router.post('/verify', codeLimiter, validate(verifySchema), ah(async (req, res) => {
  const { challengeId, code } = req.body;
  const ch = await prisma.loginChallenge.findUnique({ where: { id: challengeId }, include: { user: { include: { adminProfile: true, survivorProfile: true } } } });
  const fail = async (reason, errCode = 'invalid_code') => {
    await audit(req, { action: 'auth.code_failed', entityType: 'user', entityId: ch?.userId, success: false, actor: ch?.user, context: { reason } });
    throw unauthorized(errCode, errCode === 'code_expired' ? 'This code has expired. Please sign in again.' : 'The verification code is not valid.');
  };
  if (!ch || ch.consumedAt) return fail('missing_or_used');
  if (ch.expiresAt < new Date()) return fail('expired', 'code_expired');
  if (ch.attempts >= 5) return fail('too_many_attempts', 'code_expired');

  if (!safeEqualHex(hmac(normaliseCode(code)), ch.codeHash)) {
    await prisma.loginChallenge.update({ where: { id: ch.id }, data: { attempts: { increment: 1 } } });
    return fail('mismatch');
  }
  // Single-use: atomically consume (guards against a race of two parallel submissions).
  const consumed = await prisma.loginChallenge.updateMany({ where: { id: ch.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (consumed.count !== 1) return fail('race');

  const user = ch.user;
  if (user.status !== 'ACTIVE') return fail('inactive');
  await startSession(req, res, user);
  res.json({ user: serialiseUser(user) });
}));

router.post('/logout', requireAuth, ah(async (req, res) => {
  await prisma.session.update({ where: { id: req.sessionId }, data: { revokedAt: new Date() } });
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions(0), maxAge: undefined });
  await audit(req, { action: 'auth.logout', entityType: 'user', entityId: req.user.id });
  res.json({ ok: true });
}));

router.get('/me', requireAuth, (req, res) => res.json({ user: serialiseUser(req.user) }));

router.patch('/me', requireAuth, validate(z.object({
  preferredLanguage: language.optional(),
  displayName: z.string().trim().max(80).optional(),
})), ah(async (req, res) => {
  const { preferredLanguage, displayName } = req.body;
  if (preferredLanguage) await prisma.user.update({ where: { id: req.user.id }, data: { preferredLanguage } });
  if (displayName !== undefined && req.user.role === 'SURVIVOR') {
    await prisma.survivorProfile.update({ where: { userId: req.user.id }, data: { displayName: displayName || null } });
  }
  const u = await prisma.user.findUnique({ where: { id: req.user.id }, include: { adminProfile: true, survivorProfile: true } });
  res.json({ user: serialiseUser(u) });
}));

// ─── Password reset (enumeration-safe) ───
router.post('/password/forgot', authLimiter, validate(z.object({ email })), ah(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { email: req.body.email } });
  if (user && user.status === 'ACTIVE') {
    const token = randomToken(32);
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hmac(token), expiresAt: new Date(Date.now() + 30 * 60_000) },
    });
    await sendMail({
      to: user.email,
      subject: 'Password reset',
      text: `Use this link within 30 minutes to choose a new password:\n${config.clientOrigin}/reset-password?token=${token}\n\nIf you did not request this, ignore this message.`,
    });
    await audit(req, { action: 'auth.password_reset_requested', entityType: 'user', entityId: user.id, actor: user });
  }
  res.json({ ok: true });
}));

router.post('/password/reset', authLimiter, validate(z.object({ token: z.string().min(20).max(200), password })), ah(async (req, res) => {
  const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hmac(req.body.token) } });
  if (!row || row.usedAt || row.expiresAt < new Date()) throw badRequest('invalid_reset_token', 'This reset link is invalid or has expired.');
  await prisma.$transaction([
    prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.user.update({ where: { id: row.userId }, data: { passwordHash: await hashPassword(req.body.password), failedLoginCount: 0, lockedUntil: null } }),
    prisma.session.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  await audit(req, { action: 'auth.password_reset', entityType: 'user', entityId: row.userId, actor: { id: row.userId } });
  res.json({ ok: true });
}));

router.post('/password/change', requireAuth, validate(z.object({ currentPassword: z.string().min(1).max(128), newPassword: password })), ah(async (req, res) => {
  const ok = await argon2.verify(req.user.passwordHash, req.body.currentPassword).catch(() => false);
  if (!ok) {
    await audit(req, { action: 'auth.password_change_failed', entityType: 'user', entityId: req.user.id, success: false });
    throw badRequest('invalid_current_password', 'Current password is incorrect.');
  }
  await prisma.$transaction([
    prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await hashPassword(req.body.newPassword) } }),
    prisma.session.updateMany({ where: { userId: req.user.id, revokedAt: null, NOT: { id: req.sessionId } }, data: { revokedAt: new Date() } }),
  ]);
  await audit(req, { action: 'auth.password_changed', entityType: 'user', entityId: req.user.id });
  res.json({ ok: true });
}));

export default router;
