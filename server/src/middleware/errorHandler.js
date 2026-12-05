// Privacy-aware error handling: never leak stack traces, SQL, or record contents to clients.
import multer from 'multer';
import { HttpError } from '../lib/errors.js';
import { config } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'not_found' });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.code, message: err.message, details: err.details });
  }
  if (err instanceof multer.MulterError) {
    const map = { LIMIT_FILE_SIZE: 'file_too_large', LIMIT_FILE_COUNT: 'too_many_files', LIMIT_UNEXPECTED_FILE: 'unexpected_file' };
    return res.status(400).json({ error: map[err.code] || 'upload_error' });
  }
  // Prisma: malformed UUID (P2023) or missing record (P2025) -> 404 without details.
  if (err?.code === 'P2023' || err?.code === 'P2025') return res.status(404).json({ error: 'not_found' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'payload_too_large' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_json' });
  // Log server-side only (no request bodies — they may contain survivor data).
  console.error(`[error] ${req.method} ${req.path}:`, config.isProd ? err?.message : err);
  res.status(500).json({ error: 'server_error', message: 'Something went wrong. Please try again.' });
}
