// Private, encrypted evidence storage.
// * Files are held in memory by multer, type-checked by MAGIC BYTES (client MIME is not trusted),
//   encrypted with AES-256-GCM and written under EVIDENCE_DIR with a random opaque name.
// * EVIDENCE_DIR is never served statically. Viewing requires a short-lived, user-bound token.
// * In production on ephemeral hosts, swap writeObject/readObject for a private object store
//   (e.g. S3/R2 with server-side encryption) — the rest of the code is storage-agnostic.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { encryptBuffer, decryptBuffer, sha256 } from '../lib/crypto.js';
import { badRequest } from '../lib/errors.js';

const SIGNATURES = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/webp', ext: 'webp', test: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  { mime: 'application/pdf', ext: 'pdf', test: (b) => b.toString('ascii', 0, 5) === '%PDF-' },
  { mime: 'audio/mpeg', ext: 'mp3', test: (b) => b.toString('ascii', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) },
  { mime: 'audio/wav', ext: 'wav', test: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE' },
  { mime: 'audio/ogg', ext: 'ogg', test: (b) => b.toString('ascii', 0, 4) === 'OggS' },
  { mime: 'audio/webm', ext: 'webm', test: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
  { mime: 'audio/mp4', ext: 'm4a', test: (b) => b.toString('ascii', 4, 8) === 'ftyp' },
];

export const ALLOWED_DESCRIPTION = 'JPEG, PNG, WebP, PDF, MP3, WAV, OGG, WebM audio, M4A';

export function sniffType(buf) {
  if (!buf || buf.length < 12) return null;
  return SIGNATURES.find((s) => s.test(buf)) ?? null;
}

export const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxEvidenceBytes, files: config.maxEvidenceFiles, fields: 40, fieldSize: 64 * 1024 },
});

function dir() {
  return path.resolve(config.evidenceDir);
}

/** Validate + encrypt + persist uploaded files. Returns metadata rows (without incidentId). */
export async function storeEvidenceFiles(files = []) {
  const prepared = files.map((f) => {
    const sig = sniffType(f.buffer);
    if (!sig) throw badRequest('unsupported_file_type', `Allowed types: ${ALLOWED_DESCRIPTION}`, { file: f.originalname });
    return { f, sig };
  });
  await fs.mkdir(dir(), { recursive: true });
  const rows = [];
  for (const { f, sig } of prepared) {
    const storageKey = `${crypto.randomUUID()}.bin`;
    const { data, iv, authTag } = encryptBuffer(f.buffer);
    await fs.writeFile(path.join(dir(), storageKey), data, { mode: 0o600 });
    rows.push({
      originalName: sanitiseName(f.originalname, sig.ext),
      mimeType: sig.mime,
      sizeBytes: f.size,
      storageKey,
      iv,
      authTag,
      sha256: sha256(f.buffer),
    });
  }
  return rows;
}

export async function removeStoredFiles(rows) {
  await Promise.all(rows.map((r) => fs.rm(path.join(dir(), r.storageKey), { force: true })));
}

export async function readEvidence(row) {
  if (!/^[0-9a-f-]{36}\.bin$/.test(row.storageKey)) throw new Error('invalid storage key');
  const enc = await fs.readFile(path.join(dir(), row.storageKey));
  return decryptBuffer(enc, row.iv, row.authTag);
}

function sanitiseName(name, ext) {
  const base = String(name || 'evidence').replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 80) || 'evidence';
  return base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
}

// ─── Short-lived viewing tokens (60 s, bound to user + session + evidence) ───
export function issueViewToken({ evidenceId, userId, sessionId }) {
  return jwt.sign({ eid: evidenceId, uid: userId, sid: sessionId }, config.evidenceTokenSecret, {
    expiresIn: 60,
    issuer: 'safeher',
    audience: 'evidence-view',
  });
}

export function verifyViewToken(token) {
  return jwt.verify(token, config.evidenceTokenSecret, { issuer: 'safeher', audience: 'evidence-view' });
}
