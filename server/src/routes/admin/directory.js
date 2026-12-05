// Support centers, services, and verified knowledge articles used by the AI (Super Admin only).
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { ah, notFound } from '../../lib/errors.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { audit } from '../../services/audit.js';
import { TOPIC_OWNER } from '../content.js';

const router = Router();
router.use(requireRole('SUPER_ADMIN'));

const opt = (max) => z.string().trim().max(max).optional().nullable().or(z.literal('')).transform((v) => v || null);
const centerSchema = z.object({
  name: z.string().trim().min(2).max(200),
  city: z.string().trim().min(2).max(80),
  region: z.string().trim().min(2).max(80),
  address: opt(300), phone: opt(40), email: opt(200), hours: opt(200),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  isVerified: z.boolean().default(false),
  isDemo: z.boolean().default(false),
  isActive: z.boolean().default(true),
  verificationNote: opt(500),
});

router.get('/centers', ah(async (_req, res) => {
  res.json({ centers: await prisma.supportCenter.findMany({ include: { services: true }, orderBy: { name: 'asc' } }) });
}));
router.post('/centers', validate(centerSchema), ah(async (req, res) => {
  const c = await prisma.supportCenter.create({ data: req.body });
  await audit(req, { action: 'directory.center_created', entityType: 'support_center', entityId: c.id });
  res.status(201).json({ center: c });
}));
router.put('/centers/:id', validate(centerSchema), ah(async (req, res) => {
  const c = await prisma.supportCenter.update({ where: { id: req.params.id }, data: req.body }).catch(() => { throw notFound(); });
  await audit(req, { action: 'directory.center_updated', entityType: 'support_center', entityId: c.id, context: { isVerified: c.isVerified, isActive: c.isActive } });
  res.json({ center: c });
}));
// Records that a Super Admin confirmed the center's details with the center itself today.
router.post('/centers/:id/verify', validate(z.object({ note: opt(500) })), ah(async (req, res) => {
  const c = await prisma.supportCenter.update({
    where: { id: req.params.id },
    data: { isVerified: true, lastVerifiedAt: new Date(), verificationNote: req.body.note ?? undefined },
  }).catch(() => { throw notFound(); });
  await audit(req, { action: 'directory.center_verified', entityType: 'support_center', entityId: c.id });
  res.json({ center: c });
}));

const serviceSchema = z.object({
  centerId: z.string().uuid().nullable().optional(),
  category: z.enum(['LEGAL', 'HEALTHCARE', 'PSYCHOLOGICAL', 'PROTECTION', 'SHELTER', 'EMERGENCY', 'ONE_STOP']),
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(2000),
  phone: opt(40), availability: opt(200),
  isVerified: z.boolean().default(false),
  isDemo: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
router.get('/services', ah(async (_req, res) => {
  res.json({ services: await prisma.supportService.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }] }) });
}));
router.post('/services', validate(serviceSchema), ah(async (req, res) => {
  const s = await prisma.supportService.create({ data: req.body });
  await audit(req, { action: 'directory.service_created', entityType: 'support_service', entityId: s.id });
  res.status(201).json({ service: s });
}));
router.put('/services/:id', validate(serviceSchema), ah(async (req, res) => {
  const s = await prisma.supportService.update({ where: { id: req.params.id }, data: req.body }).catch(() => { throw notFound(); });
  await audit(req, { action: 'directory.service_updated', entityType: 'support_service', entityId: s.id, context: { isVerified: s.isVerified } });
  res.json({ service: s });
}));

const articleSchema = z.object({
  topic: z.string().trim().min(2).max(60),
  language: z.enum(['en', 'am', 'om', 'ti']),
  title: z.string().trim().min(2).max(200),
  content: z.string().trim().min(10).max(8000),
  keywords: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  isVerified: z.boolean().default(true),
  source: opt(500),
});
// Platform topics are approved by the Super Admin directly. Topics owned by a department
// (legal / healthcare / psychological) go to that department's review queue instead.
function knowledgeData(req) {
  const owned = Boolean(TOPIC_OWNER[req.body.topic]);
  const approved = !owned && req.body.isVerified;
  return {
    ...req.body,
    isVerified: approved,
    reviewStatus: approved ? 'APPROVED' : 'PENDING_REVIEW',
    reviewedById: approved ? req.user.id : null,
    reviewedAt: approved ? new Date() : null,
    updatedById: req.user.id,
  };
}
router.get('/knowledge', ah(async (_req, res) => {
  res.json({ articles: await prisma.knowledgeArticle.findMany({ orderBy: [{ topic: 'asc' }, { language: 'asc' }] }) });
}));
router.post('/knowledge', validate(articleSchema), ah(async (req, res) => {
  const a = await prisma.knowledgeArticle.create({ data: knowledgeData(req) });
  await audit(req, { action: 'knowledge.created', entityType: 'knowledge_article', entityId: a.id });
  res.status(201).json({ article: a });
}));
router.put('/knowledge/:id', validate(articleSchema), ah(async (req, res) => {
  const a = await prisma.knowledgeArticle.update({ where: { id: req.params.id }, data: knowledgeData(req) }).catch(() => { throw notFound(); });
  await audit(req, { action: 'knowledge.updated', entityType: 'knowledge_article', entityId: a.id });
  res.json({ article: a });
}));
router.delete('/knowledge/:id', ah(async (req, res) => {
  await prisma.knowledgeArticle.delete({ where: { id: req.params.id } }).catch(() => { throw notFound(); });
  await audit(req, { action: 'knowledge.deleted', entityType: 'knowledge_article', entityId: req.params.id });
  res.json({ ok: true });
}));

router.get('/contact-messages', ah(async (_req, res) => {
  res.json({ messages: await prisma.contactMessage.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }) });
}));
router.post('/contact-messages/:id/handled', ah(async (req, res) => {
  await prisma.contactMessage.update({ where: { id: req.params.id }, data: { handledAt: new Date() } }).catch(() => { throw notFound(); });
  res.json({ ok: true });
}));

export default router;
