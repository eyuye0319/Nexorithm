import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config/env.js';
import { csrfGuard, noStore } from './middleware/security.js';
import { globalLimiter } from './middleware/rateLimits.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import reportRoutes from './routes/reports.js';
import evidenceRoutes from './routes/evidence.js';
import emergencyRoutes from './routes/emergency.js';
import chatRoutes from './routes/chat.js';
import supportRoutes from './routes/support.js';
import notificationRoutes from './routes/notifications.js';
import messageRoutes from './routes/messages.js';
import departmentRoutes from './routes/department.js';
import contentRoutes from './routes/content.js';
import adminDashboard from './routes/admin/dashboard.js';
import adminCases from './routes/admin/cases.js';
import adminUsers from './routes/admin/users.js';
import adminAudit from './routes/admin/audit.js';
import adminEmergencies from './routes/admin/emergencies.js';
import adminDirectory from './routes/admin/directory.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind one reverse proxy (Render/Fly/Nginx) — needed for correct client IPs

  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'no-referrer' },
  }));
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', globalLimiter, noStore, csrfGuard);

  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'kelela-api' }));

  app.use('/api/auth', authRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/evidence', evidenceRoutes);
  app.use('/api/emergency', emergencyRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/support', supportRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/messages', messageRoutes);
  app.use('/api/department', requireAuth, departmentRoutes);
  app.use('/api/content', requireAuth, contentRoutes);
  // adminAudit goes first: it gates per route (privacy concerns may be raised by any admin).
  // The others gate the whole router with requireRole('SUPER_ADMIN').
  app.use('/api/admin', requireAuth, adminAudit, adminDashboard, adminCases, adminUsers, adminEmergencies, adminDirectory);

  app.use('/api', notFoundHandler);

  // Production: serve the built React app from the same origin (keeps SameSite=Strict cookies working).
  const clientDir = process.env.CLIENT_DIST_DIR && path.resolve(process.env.CLIENT_DIST_DIR);
  if (clientDir && fs.existsSync(path.join(clientDir, 'index.html'))) {
    const pageCsp = [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
      "img-src 'self' data: blob:", "media-src 'self' blob:", "connect-src 'self'", "frame-src 'self'",
      "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
    ].join('; ');
    const setPageHeaders = (res) => res.set('Content-Security-Policy', pageCsp);
    app.use(express.static(clientDir, { index: false, maxAge: '7d', setHeaders: setPageHeaders }));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      setPageHeaders(res);
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
