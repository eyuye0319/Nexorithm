// CSRF defence for cookie-authenticated requests:
//  1. Session cookie is SameSite=Strict.
//  2. State-changing requests must carry the custom header X-SafeHer-Request (cannot be set cross-site
//     without a CORS preflight, which our CORS policy rejects for foreign origins).
//  3. If an Origin header is present it must match the configured client origin.
import { config } from '../config/env.js';
import { forbidden } from '../lib/errors.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function csrfGuard(req, _res, next) {
  if (SAFE.has(req.method)) return next();
  if (req.get('X-SafeHer-Request') !== '1') return next(forbidden('csrf_header_missing'));
  const origin = req.get('Origin');
  if (origin && origin !== config.clientOrigin && !(origin.startsWith('http://localhost') && !config.isProd)) {
    return next(forbidden('bad_origin'));
  }
  next();
}

/** Sensitive API responses must never be cached by browsers or proxies. */
export function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
}
