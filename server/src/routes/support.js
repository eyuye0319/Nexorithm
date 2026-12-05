// Public support directory. Coordinates sent for "nearby" search are used only to compute
// distances for this response — they are never stored or logged.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { ah } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';
import { contactLimiter } from '../middleware/rateLimits.js';
import { ONLINE_CATEGORIES, PHYSICAL_CATEGORIES } from '../services/cases.js';

import { haversineKm } from '../lib/geo.js';

const router = Router();

export { haversineKm };

const centersQuery = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  city: z.string().trim().max(80).optional(),
  category: z.enum(['LEGAL', 'HEALTHCARE', 'PSYCHOLOGICAL', 'PROTECTION', 'SHELTER', 'EMERGENCY', 'ONE_STOP']).optional(),
  q: z.string().trim().max(80).optional(),
});

router.get('/centers', validate(centersQuery, 'query'), ah(async (req, res) => {
  const { lat, lng, city, category, q } = req.validQuery;
  const centers = await prisma.supportCenter.findMany({
    where: {
      isActive: true,
      ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
      ...(q ? { OR: ['name', 'address', 'city', 'region'].map((f) => ({ [f]: { contains: q, mode: 'insensitive' } })) } : {}),
      ...(category ? { services: { some: { category, isActive: true } } } : {}),
    },
    include: { services: { where: { isActive: true } } },
  });
  const out = centers.map((c) => ({
    ...c,
    distanceKm: lat != null && lng != null && c.latitude != null && c.longitude != null
      ? Number(haversineKm({ lat, lng }, { lat: c.latitude, lng: c.longitude }).toFixed(1))
      : null,
  }));
  if (lat != null && lng != null) out.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
  res.json({ centers: out });
}));

router.get('/services', ah(async (_req, res) => {
  const services = await prisma.supportService.findMany({ where: { isActive: true }, include: { center: { select: { name: true, city: true } } }, orderBy: [{ category: 'asc' }] });
  res.json({ services });
}));

router.get('/cities', ah(async (_req, res) => {
  const rows = await prisma.supportCenter.findMany({ where: { isActive: true }, distinct: ['region', 'city'], select: { region: true, city: true } });
  res.json({ cities: rows });
}));

router.get('/meta', (_req, res) => res.json({ onlineCategories: ONLINE_CATEGORIES, physicalCategories: PHYSICAL_CATEGORIES }));

router.post('/contact', contactLimiter, validate(z.object({
  name: z.string().trim().max(100).optional().or(z.literal('')),
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
  subject: z.string().trim().min(2).max(200),
  body: z.string().trim().min(5).max(4000),
})), ah(async (req, res) => {
  const { name, email, subject, body } = req.body;
  await prisma.contactMessage.create({ data: { name: name || null, email: email || null, subject, body } });
  res.status(201).json({ ok: true });
}));

export default router;
