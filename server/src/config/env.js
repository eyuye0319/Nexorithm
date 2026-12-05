// Centralised, validated configuration. Secrets are read only from the environment.
import crypto from 'node:crypto';

const isProd = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

function required(name, { devFallback } = {}) {
  const v = process.env[name];
  if (v && v.trim()) return v.trim();
  if (!isProd && devFallback !== undefined) {
    if (!isTest) console.warn(`[config] ${name} not set — using an ephemeral development value. Set it in .env.`);
    return devFallback;
  }
  throw new Error(`Missing required environment variable ${name}`);
}

const ephemeral = () => crypto.randomBytes(48).toString('base64url');

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProd,
  isTest,
  port: Number(process.env.PORT || 4000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET', { devFallback: ephemeral() }),
  evidenceTokenSecret: required('EVIDENCE_TOKEN_SECRET', { devFallback: ephemeral() }),
  codePepper: required('CODE_PEPPER', { devFallback: ephemeral() }),
  evidenceKey: Buffer.from(
    required('EVIDENCE_ENCRYPTION_KEY', { devFallback: crypto.randomBytes(32).toString('base64') }),
    'base64',
  ),
  evidenceDir: process.env.EVIDENCE_DIR || './storage/evidence',
  maxEvidenceBytes: Number(process.env.MAX_EVIDENCE_FILE_MB || 15) * 1024 * 1024,
  maxEvidenceFiles: Number(process.env.MAX_EVIDENCE_FILES || 6),
  sessionTtlHours: 12,
  loginCodeTtlMinutes: 10,
  // Team decision (hackathon): the Super Admin signs in with email + password only, also in production.
  // Every other role still needs the emailed code. Set SUPER_ADMIN_SKIP_CODE=false to require it again.
  superAdminSkipCode: !isTest && process.env.SUPER_ADMIN_SKIP_CODE !== 'false',
  maxFailedLogins: 5,
  lockoutMinutes: 15,
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Kelela <no-reply@example.org>',
  },
  ai: {
    provider: (process.env.AI_PROVIDER || 'gemini').toLowerCase(),
    geminiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 30000),
    // Gemini 3+ only: how much the model reasons before answering (minimal | low | medium | high). Empty = model default.
    geminiThinkingLevel: (process.env.GEMINI_THINKING_LEVEL ?? 'low').trim(),
    retentionDays: Number(process.env.AI_RETENTION_DAYS || 30),
  },
  privacyPolicyVersion: '2026-12-v1',
};

if (config.evidenceKey.length !== 32) {
  throw new Error('EVIDENCE_ENCRYPTION_KEY must decode to exactly 32 bytes (base64).');
}
