// Emergency assistance requests. Kelela is NOT an emergency dispatch service: requests alert the
// One-Stop Center coordinator, who coordinates a response. The client shows this clearly.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { ah, notFound, badRequest } from '../lib/errors.js';
import { referenceNumber, trackingCode, hmac, safeEqualHex, normaliseCode } from '../lib/crypto.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { emergencyLimiter, trackLimiter } from '../middleware/rateLimits.js';
import { validate } from '../middleware/validate.js';
import { recordStatus } from '../services/cases.js';
import { notifySuperAdmins, notifyUser } from '../services/notifications.js';
import { audit } from '../services/audit.js';

const router = Router();

const createSchema = z.object({
  assistanceType: z.enum(['safety', 'medical', 'legal', 'psychological', 'other']),
  message: z.string().trim().max(1000).optional().or(z.literal('')),
  contactMethod: z.enum(['phone', 'email', 'in_app', 'none']).default('none'),
  contactValue: z.string().trim().max(200).optional().or(z.literal('')),
  shareLocation: z.boolean().default(false),
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(100000).optional(),
  }).optional().nullable(),
  incidentId: z.string().uuid().optional().nullable(),
}).refine((d) => !d.location || d.shareLocation, { message: 'Location requires explicit consent', path: ['shareLocation'] });

export const publicEmergencyView = (e) => ({
  referenceNumber: e.referenceNumber,
  assistanceType: e.assistanceType,
  status: e.status,
  survivorUpdate: e.survivorUpdate,
  locationShared: e.latitude != null,
  createdAt: e.createdAt,
  updatedAt: e.updatedAt,
});

router.post('/', emergencyLimiter, optionalAuth, validate(createSchema), ah(async (req, res) => {
  const d = req.body;
  let incidentId = null;
  if (d.incidentId) {
    // Only link to an incident the requester owns.
    const inc = req.user && await prisma.incident.findFirst({ where: { id: d.incidentId, reporterId: req.user.id } });
    if (!inc) throw badRequest('invalid_incident');
    incidentId = inc.id;
  }
  const code = trackingCode();
  const e = await prisma.emergencyRequest.create({
    data: {
      referenceNumber: referenceNumber('EM'),
      trackingCodeHash: hmac(normaliseCode(code)),
      userId: req.user?.role === 'SURVIVOR' ? req.user.id : null,
      incidentId,
      assistanceType: d.assistanceType,
      message: d.message || null,
      contactMethod: d.contactMethod,
      contactValue: d.contactMethod === 'none' || d.contactMethod === 'in_app' ? null : (d.contactValue || null),
      latitude: d.shareLocation && d.location ? d.location.latitude : null,
      longitude: d.shareLocation && d.location ? d.location.longitude : null,
      accuracyM: d.shareLocation && d.location ? d.location.accuracy ?? null : null,
      locationSharedAt: d.shareLocation && d.location ? new Date() : null,
    },
  });
  await recordStatus({ entityType: 'emergency', entityId: e.id, incidentId, toStatus: 'SUBMITTED' });
  await notifySuperAdmins('emergency_request', { ref: e.referenceNumber }, `/admin/emergencies/${e.id}`);
  if (e.userId) await notifyUser(e.userId, 'emergency_submitted', { ref: e.referenceNumber }, '/dashboard');
  await audit(req, { action: 'emergency.created', entityType: 'emergency', entityId: e.id, context: { locationShared: e.latitude != null } });
  res.status(201).json({ emergency: publicEmergencyView(e), trackingCode: code });
}));

const trackSchema = z.object({ referenceNumber: z.string().trim().toUpperCase().max(40), trackingCode: z.string().trim().max(40) });

async function authoriseTrack(req) {
  const e = await prisma.emergencyRequest.findUnique({ where: { referenceNumber: req.body.referenceNumber } });
  if (!e || !safeEqualHex(hmac(normaliseCode(req.body.trackingCode)), e.trackingCodeHash)) {
    await audit(req, { action: 'emergency.track_failed', success: false });
    throw notFound('emergency_not_found');
  }
  return e;
}

router.post('/track', trackLimiter, validate(trackSchema), ah(async (req, res) => {
  res.json({ emergency: publicEmergencyView(await authoriseTrack(req)) });
}));

router.post('/track/cancel', trackLimiter, validate(trackSchema), ah(async (req, res) => {
  const e = await authoriseTrack(req);
  if (['COMPLETED', 'CANCELLED'].includes(e.status)) return res.json({ emergency: publicEmergencyView(e) });
  const u = await prisma.emergencyRequest.update({ where: { id: e.id }, data: { status: 'CANCELLED' } });
  await recordStatus({ entityType: 'emergency', entityId: e.id, incidentId: e.incidentId, fromStatus: e.status, toStatus: 'CANCELLED' });
  await notifySuperAdmins('emergency_cancelled', { ref: e.referenceNumber }, `/admin/emergencies/${e.id}`);
  await audit(req, { action: 'emergency.cancelled_by_requester', entityType: 'emergency', entityId: e.id });
  res.json({ emergency: publicEmergencyView(u) });
}));

// One-tap SOS: the alert is sent first; location (when the browser provides it) and optional details follow.
// Authorised by the alert's reference number + private tracking code, exactly like /track.
const updateSchema = trackSchema.extend({
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(100000).optional(),
  }).optional(),
  assistanceType: z.enum(['safety', 'medical', 'legal', 'psychological', 'other']).optional(),
  message: z.string().trim().max(1000).optional(),
  contactMethod: z.enum(['phone', 'email', 'in_app', 'none']).optional(),
  contactValue: z.string().trim().max(200).optional(),
}).refine((d) => d.location || d.assistanceType || d.message || d.contactMethod, { message: 'Nothing to update' });

router.post('/track/update', trackLimiter, validate(updateSchema), ah(async (req, res) => {
  const e = await authoriseTrack(req);
  if (['COMPLETED', 'CANCELLED'].includes(e.status)) throw badRequest('emergency_closed');
  const d = req.body;
  const data = {};
  if (d.location) {
    Object.assign(data, { latitude: d.location.latitude, longitude: d.location.longitude, accuracyM: d.location.accuracy ?? null, locationSharedAt: new Date() });
  }
  if (d.assistanceType) data.assistanceType = d.assistanceType;
  if (d.message) data.message = d.message;
  if (d.contactMethod) {
    data.contactMethod = d.contactMethod;
    data.contactValue = d.contactMethod === 'none' || d.contactMethod === 'in_app' ? null : (d.contactValue || null);
  }
  const u = await prisma.emergencyRequest.update({ where: { id: e.id }, data });
  await notifySuperAdmins(d.location ? 'emergency_location' : 'emergency_details', { ref: e.referenceNumber }, `/admin/emergencies/${e.id}`);
  await audit(req, { action: d.location ? 'emergency.location_shared' : 'emergency.details_added', entityType: 'emergency', entityId: e.id });
  res.json({ emergency: publicEmergencyView(u) });
}));

router.get('/mine', requireAuth, requireRole('SURVIVOR'), ah(async (req, res) => {
  const list = await prisma.emergencyRequest.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' } });
  res.json({ emergencies: list.map(publicEmergencyView) });
}));

export default router;
