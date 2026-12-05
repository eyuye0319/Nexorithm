// Cryptographic helpers. All randomness comes from node:crypto (CSPRNG).
import crypto from 'node:crypto';
import { config } from '../config/env.js';

// Unambiguous alphabet (no 0/O, 1/I/L) — 31 symbols, 8 chars ≈ 39.6 bits of entropy.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Cryptographically secure random code using rejection-free crypto.randomInt. */
export function randomCode(length = 8, alphabet = CODE_ALPHABET) {
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[crypto.randomInt(alphabet.length)];
  return out;
}

/** Keyed hash for codes/tokens so that a DB leak does not reveal them. */
export function hmac(value) {
  return crypto.createHmac('sha256', config.codePepper).update(String(value)).digest('hex');
}

export function safeEqualHex(a, b) {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** Human-friendly reference number, e.g. SH-2612-7KQ4M9. Not a secret. */
export function referenceNumber(prefix = 'SH') {
  const d = new Date();
  const yymm = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  return `${prefix}-${yymm}-${randomCode(6)}`;
}

/** Tracking code shown once to the reporter (secret). Formatted XXXX-XXXX-XXXX. */
export function trackingCode() {
  const c = randomCode(12);
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
}

export function normaliseCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ─── AES-256-GCM for evidence at rest ───
export function encryptBuffer(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', config.evidenceKey, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { data: enc, iv: iv.toString('base64'), authTag: cipher.getAuthTag().toString('base64') };
}

export function decryptBuffer(enc, ivB64, tagB64) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', config.evidenceKey, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(enc), decipher.final()]);
}

export function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}
