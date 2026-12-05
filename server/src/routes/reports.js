import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { config } from '../config/env.js';
import { ah, badRequest, notFound, unauthorized } from '../lib/errors.js';
import { referenceNumber, trackingCode, hmac, safeEqualHex, normaliseCode } from '../lib/crypto.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { reportLimiter, trackLimiter } from '../middleware/rateLimits.js';
import { validate } from '../middleware/validate.js';
import { evidenceUpload, storeEvidenceFiles, removeStoredFiles } from '../services/evidenceStorage.js';
import { ONLINE_CATEGORIES, PHYSICAL_CATEGORIES, recordStatus, survivorTimeline, getConversation, serialiseMessage } from '../services/cases.js';
import { survivorIncidentView } from '../services/access.js';
import { notifySurvivor, notifySuperAdmins } from '../services/notifications.js';
import { audit } from '../services/audit.js';

const router = Router();

const optStr = (max) => z.string().trim().max(max).optional().or(z.literal('')).transform((v) => v || null);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => {
  const t = Date.parse(`${d}T00:00:00Z`);
  return !Number.isNaN(t) && t <= Date.now() + 86_400_000 && t >= Date.parse('1990-01-01');
}, 'Invalid incident date');

const common = {
  incidentDate: date,
  description: z.string().trim().min(10, 'Please describe what happened (at least 10 characters)').max(8000),
  preferredCenterId: z.string().uuid().optional().nullable(),
  anonymous: z.boolean().default(true),
  linkToAccount: z.boolean().default(false),
  contact: z.object({
    name: optStr(100),
    method: z.enum(['email', 'phone', 'in_app', 'none']).default('none'),
    value: optStr(200),
    safeToContact: z.boolean().default(true),
  }).default({ method: 'none' }),
  needs: z.object({
    legal: z.boolean().default(false),
    healthcare: z.boolean().default(false),
    psychological: z.boolean().default(false),
    protection: z.boolean().default(false),
  }).default({}),
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(100000).optional(),
  }).optional().nullable(),
  consent: z.object({
    process: z.literal(true, { errorMap: () => ({ message: 'Consent to process the report is required' }) }),
    shareLegal: z.boolean().default(false),
    shareHealthcare: z.boolean().default(false),
    sharePsych: z.boolean().default(false),
    contact: z.boolean().default(false),
    location: z.boolean().default(false),
  }),
  language: z.enum(['en', 'am', 'om', 'ti']).default('en'),
};

export const reportSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ONLINE'), category: z.enum(ONLINE_CATEGORIES), platform: z.string().trim().min(1).max(80), ...common }),
  z.object({
    type: z.literal('PHYSICAL'),
    category: z.enum(PHYSICAL_CATEGORIES),
    incidentTime: optStr(40),
    locationText: optStr(300),
    ...common,
  }),
]).superRefine((d, ctx) => {
  if (d.contact.method !== 'none' && d.contact.method !== 'in_app' && !d.contact.value) {
    ctx.addIssue({ code: 'custom', path: ['contact', 'value'], message: 'Please enter contact details or choose "no contact"' });
  }
  if (d.contact.method === 'email' && d.contact.value && !z.string().email().safeParse(d.contact.value).success) {
    ctx.addIssue({ code: 'custom', path: ['contact', 'value'], message: 'Invalid email address' });
  }
  if (d.location && !d.consent.location) {
    ctx.addIssue({ code: 'custom', path: ['consent', 'location'], message: 'Location can only be stored with your consent' });
  }
});

/** POST /api/reports — multipart: field `data` (JSON) + up to N `evidence` files. Works anonymously. */
router.post('/', reportLimiter, optionalAuth, evidenceUpload.array('evidence'), ah(async (req, res) => {
  let raw;
  try {
    raw = JSON.parse(req.body?.data ?? '');
  } catch {
    throw badRequest('invalid_report_payload');
  }
  const parsed = reportSchema.safeParse(raw);
  if (!parsed.success) {
    throw badRequest('validation_failed', 'Invalid input', parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  const d = parsed.data;
  if (d.linkToAccount && (!req.user || req.user.role !== 'SURVIVOR')) throw unauthorized('login_required_to_link');
  if (d.preferredCenterId && !(await prisma.supportCenter.findFirst({ where: { id: d.preferredCenterId, isActive: true } }))) {
    throw badRequest('invalid_center');
  }

  const files = await storeEvidenceFiles(req.files || []);
  const ref = referenceNumber('SH');
  const code = trackingCode();
  const reporterId = d.linkToAccount ? req.user.id : null;
  const hasContact = d.contact.method !== 'none' && d.consent.contact;

  let incident;
  try {
    incident = await prisma.$transaction(async (tx) => {
      const inc = await tx.incident.create({
        data: {
          referenceNumber: ref,
          trackingCodeHash: hmac(normaliseCode(code)),
          type: d.type,
          category: d.category,
          platform: d.type === 'ONLINE' ? d.platform : null,
          incidentDate: new Date(`${d.incidentDate}T00:00:00Z`),
          incidentTime: d.type === 'PHYSICAL' ? d.incidentTime : null,
          locationText: d.type === 'PHYSICAL' ? d.locationText : null,
          description: d.description,
          isAnonymous: d.anonymous,
          reporterId,
          preferredCenterId: d.preferredCenterId ?? null,
          needsLegal: d.needs.legal,
          needsHealthcare: d.needs.healthcare,
          needsPsychological: d.needs.psychological,
          needsProtection: d.needs.protection,
          language: d.language,
          consent: {
            create: {
              consentToProcess: true,
              consentShareLegal: d.needs.legal && d.consent.shareLegal,
              consentShareHealthcare: d.needs.healthcare && d.consent.shareHealthcare,
              consentSharePsych: d.needs.psychological && d.consent.sharePsych,
              consentContact: d.consent.contact,
              consentLocation: Boolean(d.location && d.consent.location),
              policyVersion: config.privacyPolicyVersion,
            },
          },
          contact: hasContact || (!d.anonymous && d.contact.name)
            ? { create: {
                name: d.anonymous ? null : d.contact.name,
                contactMethod: hasContact ? d.contact.method : null,
                contactValue: hasContact ? d.contact.value : null,
                safeToContact: d.contact.safeToContact,
              } }
            : undefined,
          sharedLocation: d.location && d.consent.location
            ? { create: { latitude: d.location.latitude, longitude: d.location.longitude, accuracyM: d.location.accuracy ?? null } }
            : undefined,
          evidence: files.length ? { create: files } : undefined,
        },
      });
      await recordStatus({ entityType: 'incident', entityId: inc.id, incidentId: inc.id, toStatus: 'SUBMITTED', tx });
      return inc;
    });
  } catch (e) {
    await removeStoredFiles(files);
    throw e;
  }

  await notifySurvivor(incident, 'report_submitted');
  await notifySuperAdmins('new_report', { ref, type: d.type }, `/admin/cases/${incident.id}`);
  await audit(req, {
    action: 'report.submitted',
    entityType: 'incident',
    entityId: incident.id,
    context: { type: d.type, evidenceCount: files.length, anonymous: d.anonymous, locationShared: Boolean(d.location && d.consent.location) },
  });
  res.status(201).json({ id: incident.id, referenceNumber: ref, trackingCode: code, evidenceCount: files.length });
}));

/** Survivor's own reports. */
router.get('/mine', requireAuth, requireRole('SURVIVOR'), ah(async (req, res) => {
  const incidents = await prisma.incident.findMany({
    where: { reporterId: req.user.id },
    orderBy: { createdAt: 'desc' },
    include: { assignments: true },
  });
  const out = await Promise.all(incidents.map(async (i) => survivorIncidentView(i, i.assignments, await survivorTimeline(i.id))));
  res.json({ reports: out });
}));

router.get('/mine/:id', requireAuth, requireRole('SURVIVOR'), ah(async (req, res) => {
  const i = await prisma.incident.findFirst({ where: { id: req.params.id, reporterId: req.user.id }, include: { assignments: true } });
  if (!i) {
    await audit(req, { action: 'incident.access_denied', entityType: 'incident', entityId: req.params.id, success: false, context: { reason: 'not_reporter' } });
    throw notFound('incident_not_found');
  }
  res.json({ report: survivorIncidentView(i, i.assignments, await survivorTimeline(i.id)) });
}));

// ─── Anonymous tracking with reference number + private tracking code ───
const trackSchema = z.object({
  referenceNumber: z.string().trim().toUpperCase().max(40),
  trackingCode: z.string().trim().max(40),
});

async function authoriseTracking(req) {
  const { referenceNumber: ref, trackingCode: code } = req.body;
  const inc = await prisma.incident.findUnique({ where: { referenceNumber: ref }, include: { assignments: true } });
  if (!inc || !safeEqualHex(hmac(normaliseCode(code)), inc.trackingCodeHash)) {
    await audit(req, { action: 'track.failed', success: false, context: { ref } });
    throw notFound('report_not_found', 'No report matches this reference number and tracking code.');
  }
  req.trackingAuth = true;
  return inc;
}

router.post('/track', trackLimiter, validate(trackSchema), ah(async (req, res) => {
  const inc = await authoriseTracking(req);
  const [timeline, notifications, conv, emergencies] = await Promise.all([
    survivorTimeline(inc.id),
    prisma.notification.findMany({ where: { incidentId: inc.id, audience: 'user' }, orderBy: { createdAt: 'desc' }, take: 50 }),
    getConversation('SURVIVOR_SUPPORT', inc.id),
    prisma.emergencyRequest.findMany({ where: { incidentId: inc.id }, select: { referenceNumber: true, status: true, survivorUpdate: true, createdAt: true, updatedAt: true } }),
  ]);
  const messages = await prisma.message.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: 'asc' } });
  res.json({
    report: survivorIncidentView(inc, inc.assignments, timeline),
    notifications: notifications.map((n) => ({ id: n.id, type: n.type, params: n.params, createdAt: n.createdAt, readAt: n.readAt })),
    messages: messages.map((m) => serialiseMessage(m, 'SURVIVOR')),
    emergencies,
  });
}));

router.post('/track/messages', trackLimiter, validate(trackSchema.extend({ body: z.string().trim().min(1).max(4000) })), ah(async (req, res) => {
  const inc = await authoriseTracking(req);
  const conv = await getConversation('SURVIVOR_SUPPORT', inc.id);
  const msg = await prisma.message.create({ data: { conversationId: conv.id, senderRole: 'SURVIVOR', senderId: null, body: req.body.body } });
  await notifySuperAdmins('survivor_message', { ref: inc.referenceNumber }, `/admin/cases/${inc.id}`);
  await audit(req, { action: 'message.sent', entityType: 'incident', entityId: inc.id, context: { channel: 'survivor', anonymous: true } });
  res.status(201).json({ message: serialiseMessage(msg, 'SURVIVOR') });
}));

export default router;
