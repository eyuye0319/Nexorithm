// Imports Kelela's official-knowledge source files into the database:
//   prisma/seed-data/legal/*.json  → legal_documents + legal_articles
//   prisma/seed-data/resources.json → psychological_resources
//
// Everything is imported as PENDING_REVIEW. Nothing is auto-approved: a Legal admin (legal texts)
// or Psychological admin (resources) must approve each item in the review screens before Kelela
// presents it as official. Re-running is safe: unchanged items keep their review status; an item
// whose text changed goes back to PENDING_REVIEW.
//
// Usage: npm run db:ingest   (also called from prisma/seed.js)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(here, 'seed-data');

const DOC_TYPES = new Set(['CONSTITUTION', 'PROCLAMATION', 'GUIDELINE', 'POLICY', 'STRATEGY', 'ROADMAP']);
const LANGS = new Set(['en', 'am', 'om', 'ti']);
const LANG_NAMES = { english: 'en', amharic: 'am', 'afaan oromoo': 'om', oromo: 'om', 'afan oromo': 'om', tigrinya: 'ti' };
/** Accepts codes ("am") or names ("Amharic"); ignores languages Kelela doesn't support and regional adaptations. */
function toLangCode(v) {
  const k = String(v).trim().toLowerCase();
  return LANGS.has(k) ? k : LANG_NAMES[k] ?? null;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Files hold either one { document, articles } or a { documents: [...] } bundle (policies.json). */
export function bundlesIn(json) {
  if (Array.isArray(json.documents)) return json.documents;
  if (json.document) return [json];
  return [];
}

function parseDate(v) {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function ingestBundle(prisma, { document: d, articles = [] }, stats) {
  if (!d?.slug || !d?.title) { stats.skipped.push(`document without slug/title (${d?.title ?? '?'})`); return; }
  const docType = DOC_TYPES.has(d.documentType) ? d.documentType : 'POLICY';
  const language = LANGS.has(d.language) ? d.language : 'en';
  const meta = {
    title: d.title,
    documentType: docType,
    proclamationNumber: d.proclamationNumber ?? null,
    issuingAuthority: d.issuingAuthority ?? null,
    publicationDate: parseDate(d.publicationDate),
    sourceUrl: d.sourceUrl ?? null,
    sourceNote: d.sourceNote ?? null,
    language,
  };
  const existing = await prisma.legalDocument.findUnique({ where: { slug: d.slug } });
  const doc = existing
    ? await prisma.legalDocument.update({ where: { id: existing.id }, data: meta })
    : await prisma.legalDocument.create({ data: { slug: d.slug, ...meta, reviewStatus: 'PENDING_REVIEW' } });
  stats.documents++;

  const seen = new Map();
  for (const a of articles) {
    if (!a?.articleNumber || !a?.originalText) { stats.skipped.push(`${d.slug}: article without number/text`); continue; }
    // Several excerpts may share a locator (e.g. "announcement"): keep them distinct.
    let num = String(a.articleNumber).trim().slice(0, 60);
    const n = (seen.get(num) ?? 0) + 1;
    seen.set(num, n);
    if (n > 1) num = `${num} (${n})`;

    const data = {
      articleTitle: a.articleTitle ?? null,
      originalText: a.originalText.trim(),
      simplifiedExplanation: a.simplifiedExplanation ?? null,
      topics: Array.isArray(a.topics) ? a.topics : [],
      sourceUrl: a.sourceUrl ?? d.sourceUrl ?? null,
    };
    const key = { documentId_articleNumber_language: { documentId: doc.id, articleNumber: num, language } };
    const prev = await prisma.legalArticle.findUnique({ where: key });
    if (!prev) {
      await prisma.legalArticle.create({ data: { documentId: doc.id, articleNumber: num, language, ...data, reviewStatus: 'PENDING_REVIEW' } });
      stats.articlesCreated++;
    } else if (prev.originalText !== data.originalText || prev.simplifiedExplanation !== data.simplifiedExplanation || prev.articleTitle !== data.articleTitle) {
      await prisma.legalArticle.update({ where: { id: prev.id }, data: { ...data, reviewStatus: 'PENDING_REVIEW', reviewedById: null, reviewedAt: null } });
      stats.articlesReset++;
    } else {
      // Text unchanged: keep the reviewer's decision; refresh tags/links only.
      await prisma.legalArticle.update({ where: { id: prev.id }, data: { topics: data.topics, sourceUrl: data.sourceUrl } });
      stats.articlesUnchanged++;
    }
  }
}

async function ingestResources(prisma, stats) {
  const file = path.join(DATA, 'resources.json');
  if (!fs.existsSync(file)) return;
  const { resources = [] } = readJson(file);
  for (const r of resources) {
    if (!r?.title || !r?.author) continue;
    const language = LANGS.has(r.language) ? r.language : 'en';
    const data = {
      author: r.author,
      description: r.description ?? '',
      resourceType: r.resourceType ?? 'BOOK',
      topic: r.topic ?? 'trauma_understanding',
      suitableAudience: r.suitableAudience ?? 'general',
      publisher: r.publisher ?? null,
      publicationYear: Number.isInteger(r.publicationYear) ? r.publicationYear : null,
      sourceUrl: r.sourceUrl ?? null,
      accessUrl: r.accessUrl ?? null,
      contentWarning: r.contentWarning ?? null,
      // Only languages we support, and only where the source confirmed an official edition.
      officialTranslations: [...new Set((r.officialTranslations ?? []).map(toLangCode))].filter((l) => l && l !== language),
    };
    const prev = await prisma.psychologicalResource.findUnique({ where: { title_language: { title: r.title, language } } });
    if (!prev) {
      await prisma.psychologicalResource.create({ data: { title: r.title, language, ...data, reviewStatus: 'PENDING_REVIEW' } });
      stats.resourcesCreated++;
    } else if (prev.description !== data.description || prev.author !== data.author || prev.contentWarning !== data.contentWarning || prev.accessUrl !== data.accessUrl
      || prev.officialTranslations.join() !== data.officialTranslations.join()) {
      await prisma.psychologicalResource.update({ where: { id: prev.id }, data: { ...data, reviewStatus: 'PENDING_REVIEW', reviewedById: null, reviewedAt: null } });
      stats.resourcesReset++;
    }
  }
}

export async function ingestKnowledge(prisma, { quiet = false } = {}) {
  const stats = { documents: 0, articlesCreated: 0, articlesReset: 0, articlesUnchanged: 0, resourcesCreated: 0, resourcesReset: 0, skipped: [] };
  const legalDir = path.join(DATA, 'legal');
  if (fs.existsSync(legalDir)) {
    for (const f of fs.readdirSync(legalDir).filter((x) => x.endsWith('.json')).sort()) {
      for (const b of bundlesIn(readJson(path.join(legalDir, f)))) await ingestBundle(prisma, b, stats);
    }
  }
  await ingestResources(prisma, stats);
  if (!quiet) {
    console.log(`Kelela knowledge: ${stats.documents} documents; articles +${stats.articlesCreated} new, ${stats.articlesReset} changed (back to review), ${stats.articlesUnchanged} unchanged; resources +${stats.resourcesCreated} new, ${stats.resourcesReset} changed.`);
    if (stats.skipped.length) console.log('Skipped:', stats.skipped.join('; '));
    console.log('All new or changed items are PENDING_REVIEW until a Legal / Psychological admin approves them.');
  }
  return stats;
}

// Run directly: node prisma/ingest.js
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try { await ingestKnowledge(prisma); } finally { await prisma.$disconnect(); }
}
