// Review of Kelela's official knowledge by the responsible department (mounted at /api/content).
//   Legal admins          → legal documents and articles, plus knowledge articles with topic "legal"
//   Psychological admins  → psychological resources (books/guides), plus knowledge topic "psychological"
//   Healthcare admins     → knowledge topic "healthcare" (the brief's health_knowledge)
//   Super Admin           → read-only view of everything here (directory + platform knowledge are
//                           managed in /api/admin)
// Every change is audited. Any edit to content puts it back to PENDING_REVIEW, so Kelela only ever
// presents text that a reviewer approved in its current form.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { ah, notFound } from '../lib/errors.js';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { audit } from '../services/audit.js';

const router = Router();

/** Knowledge topics owned by each department (others are platform topics owned by the Super Admin). */
export const TOPIC_OWNER = { legal: 'LEGAL_ADMIN', healthcare: 'MEDICAL_ADMIN', psychological: 'PSYCH_ADMIN' };
const TOPIC_BY_ROLE = { LEGAL_ADMIN: 'legal', MEDICAL_ADMIN: 'healthcare', PSYCH_ADMIN: 'psychological' };

const reviewSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'PENDING_REVIEW', 'ARCHIVED']),
  note: z.string().trim().max(1000).optional().nullable(),
});
const reviewData = (req) => ({
  reviewStatus: req.body.status,
  reviewNote: req.body.note || null,
  reviewedById: req.user.id,
  reviewedAt: new Date(),
});
const READ_ONLY_SUPER = 'SUPER_ADMIN';

// ───────────────────────────── Legal ─────────────────────────────

const legalRead = requireRole('LEGAL_ADMIN', READ_ONLY_SUPER);
const legalWrite = requireRole('LEGAL_ADMIN');

router.get('/legal/documents', legalRead, ah(async (_req, res) => {
  const docs = await prisma.legalDocument.findMany({ orderBy: { title: 'asc' } });
  const counts = await prisma.legalArticle.groupBy({ by: ['documentId', 'reviewStatus'], _count: { _all: true } });
  res.json({
    documents: docs.map((d) => ({
      ...d,
      articleCounts: Object.fromEntries(counts.filter((c) => c.documentId === d.id).map((c) => [c.reviewStatus, c._count._all])),
    })),
  });
}));

router.get('/legal/documents/:id', legalRead, ah(async (req, res) => {
  const doc = await prisma.legalDocument.findUnique({ where: { id: req.params.id }, include: { articles: true } }).catch(() => null);
  if (!doc) throw notFound();
  // Natural article order (2 < 10 < 553); non-numeric sections keep their relative order at the end.
  doc.articles.sort((a, b) => (parseInt(a.articleNumber, 10) || 1e9) - (parseInt(b.articleNumber, 10) || 1e9) || a.articleNumber.localeCompare(b.articleNumber));
  res.json({ document: doc });
}));

router.patch('/legal/documents/:id/review', legalWrite, validate(reviewSchema), ah(async (req, res) => {
  const d = await prisma.legalDocument.update({ where: { id: req.params.id }, data: reviewData(req) }).catch(() => { throw notFound(); });
  await audit(req, { action: 'legal.document_reviewed', entityType: 'legal_document', entityId: d.id, context: { status: d.reviewStatus } });
  res.json({ document: d });
}));

router.patch('/legal/articles/:id/review', legalWrite, validate(reviewSchema), ah(async (req, res) => {
  const a = await prisma.legalArticle.update({ where: { id: req.params.id }, data: reviewData(req) }).catch(() => { throw notFound(); });
  await audit(req, { action: 'legal.article_reviewed', entityType: 'legal_article', entityId: a.id, context: { status: a.reviewStatus, articleNumber: a.articleNumber } });
  res.json({ article: a });
}));

router.put('/legal/articles/:id', legalWrite, validate(z.object({
  articleTitle: z.string().trim().max(300).nullable().optional(),
  originalText: z.string().trim().min(5).max(20000),
  simplifiedExplanation: z.string().trim().max(3000).nullable().optional(),
  topics: z.array(z.string().trim().min(2).max(40)).max(15).default([]),
})), ah(async (req, res) => {
  const before = await prisma.legalArticle.findUnique({ where: { id: req.params.id } }).catch(() => null);
  if (!before) throw notFound();
  const a = await prisma.legalArticle.update({
    where: { id: before.id },
    data: { ...req.body, reviewStatus: 'PENDING_REVIEW', reviewedById: null, reviewedAt: null, reviewNote: null },
  });
  await audit(req, {
    action: 'legal.article_edited', entityType: 'legal_article', entityId: a.id,
    context: { articleNumber: a.articleNumber, originalTextChanged: before.originalText !== a.originalText },
  });
  res.json({ article: a });
}));

// ───────────────────────────── Psychological resources ─────────────────────────────

const psychRead = requireRole('PSYCH_ADMIN', READ_ONLY_SUPER);
const psychWrite = requireRole('PSYCH_ADMIN');
const url = z.string().trim().url().max(500).refine((u) => /^https?:\/\//i.test(u), 'http(s) only').nullable().optional().or(z.literal('').transform(() => null));
const resourceSchema = z.object({
  title: z.string().trim().min(2).max(300),
  author: z.string().trim().min(2).max(300),
  description: z.string().trim().min(10).max(2000),
  resourceType: z.enum(['BOOK', 'WORKBOOK', 'GUIDE', 'HANDBOOK', 'ARTICLE', 'VIDEO']),
  topic: z.enum(['trauma_understanding', 'self_help', 'stress_management', 'clinical_care', 'recovery', 'wellbeing']),
  suitableAudience: z.enum(['survivors', 'health_workers', 'general']),
  language: z.enum(['en', 'am', 'om', 'ti']).default('en'),
  publisher: z.string().trim().max(200).nullable().optional(),
  publicationYear: z.number().int().min(1800).max(2100).nullable().optional(),
  sourceUrl: url,
  accessUrl: url,
  contentWarning: z.string().trim().max(500).nullable().optional(),
  officialTranslations: z.array(z.enum(['en', 'am', 'om', 'ti'])).max(4).default([]),
});

router.get('/resources', psychRead, ah(async (_req, res) => {
  res.json({ resources: await prisma.psychologicalResource.findMany({ orderBy: [{ reviewStatus: 'asc' }, { title: 'asc' }] }) });
}));
router.post('/resources', psychWrite, validate(resourceSchema), ah(async (req, res) => {
  const r = await prisma.psychologicalResource.create({ data: { ...req.body, reviewStatus: 'PENDING_REVIEW' } });
  await audit(req, { action: 'resource.created', entityType: 'psychological_resource', entityId: r.id });
  res.status(201).json({ resource: r });
}));
router.put('/resources/:id', psychWrite, validate(resourceSchema), ah(async (req, res) => {
  const r = await prisma.psychologicalResource.update({
    where: { id: req.params.id },
    data: { ...req.body, reviewStatus: 'PENDING_REVIEW', reviewedById: null, reviewedAt: null, reviewNote: null },
  }).catch(() => { throw notFound(); });
  await audit(req, { action: 'resource.edited', entityType: 'psychological_resource', entityId: r.id });
  res.json({ resource: r });
}));
router.patch('/resources/:id/review', psychWrite, validate(reviewSchema), ah(async (req, res) => {
  const r = await prisma.psychologicalResource.update({ where: { id: req.params.id }, data: reviewData(req) }).catch(() => { throw notFound(); });
  await audit(req, { action: 'resource.reviewed', entityType: 'psychological_resource', entityId: r.id, context: { status: r.reviewStatus } });
  res.json({ resource: r });
}));

// ───────────────────────────── Department knowledge (health / psychological / legal) ─────────────────────────────

const deptRead = requireRole('LEGAL_ADMIN', 'MEDICAL_ADMIN', 'PSYCH_ADMIN', READ_ONLY_SUPER);
const deptWrite = requireRole('LEGAL_ADMIN', 'MEDICAL_ADMIN', 'PSYCH_ADMIN');

function ownTopic(req) {
  return TOPIC_BY_ROLE[req.user.role];
}
async function loadOwnArticle(req) {
  const a = await prisma.knowledgeArticle.findUnique({ where: { id: req.params.id } }).catch(() => null);
  // Another department's article is reported as not found (same rule as case access).
  if (!a || a.topic !== ownTopic(req)) throw notFound();
  return a;
}

router.get('/knowledge', deptRead, ah(async (req, res) => {
  const topic = req.user.role === READ_ONLY_SUPER ? { in: Object.keys(TOPIC_OWNER) } : ownTopic(req);
  res.json({ topic: ownTopic(req) ?? null, articles: await prisma.knowledgeArticle.findMany({ where: { topic }, orderBy: [{ language: 'asc' }, { title: 'asc' }] }) });
}));

const knowledgeSchema = z.object({
  language: z.enum(['en', 'am', 'om', 'ti']),
  title: z.string().trim().min(2).max(200),
  content: z.string().trim().min(10).max(8000),
  keywords: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  source: z.string().trim().max(500).nullable().optional(),
});
router.post('/knowledge', deptWrite, validate(knowledgeSchema), ah(async (req, res) => {
  const a = await prisma.knowledgeArticle.create({
    data: { ...req.body, topic: ownTopic(req), reviewStatus: 'PENDING_REVIEW', isVerified: false, updatedById: req.user.id },
  });
  await audit(req, { action: 'knowledge.created', entityType: 'knowledge_article', entityId: a.id, context: { topic: a.topic } });
  res.status(201).json({ article: a });
}));
router.put('/knowledge/:id', deptWrite, validate(knowledgeSchema), ah(async (req, res) => {
  const before = await loadOwnArticle(req);
  const a = await prisma.knowledgeArticle.update({
    where: { id: before.id },
    data: { ...req.body, reviewStatus: 'PENDING_REVIEW', isVerified: false, reviewedById: null, reviewedAt: null, updatedById: req.user.id },
  });
  await audit(req, { action: 'knowledge.updated', entityType: 'knowledge_article', entityId: a.id, context: { topic: a.topic } });
  res.json({ article: a });
}));
router.patch('/knowledge/:id/review', deptWrite, validate(reviewSchema), ah(async (req, res) => {
  const before = await loadOwnArticle(req);
  const a = await prisma.knowledgeArticle.update({
    where: { id: before.id },
    data: { ...reviewData(req), isVerified: req.body.status === 'APPROVED' },
  });
  await audit(req, { action: 'knowledge.reviewed', entityType: 'knowledge_article', entityId: a.id, context: { topic: a.topic, status: a.reviewStatus } });
  res.json({ article: a });
}));

export default router;
