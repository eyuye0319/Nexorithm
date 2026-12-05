// Verified knowledge retrieval (RAG over the curated knowledge base + support directory).
// Scoring = topic match with detected intents + keyword overlap; same-language first, English fallback.
import { prisma } from '../../lib/prisma.js';
import { INTENT_TO_CATEGORY } from './intent.js';

function tokenise(text) {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
}

export async function retrieveKnowledge({ text, intents, language, limit = 3 }) {
  const langs = language === 'en' ? ['en'] : [language, 'en'];
  const articles = await prisma.knowledgeArticle.findMany({ where: { reviewStatus: 'APPROVED', language: { in: langs } } });
  const words = new Set(tokenise(text));
  const lower = text.toLowerCase();
  const scored = articles.map((a) => {
    let s = 0;
    if (intents.includes(a.topic)) s += 5 - Math.min(intents.indexOf(a.topic), 3);
    for (const k of a.keywords) if (lower.includes(k.toLowerCase())) s += 2;
    for (const w of tokenise(a.title)) if (words.has(w)) s += 1;
    // Language only breaks ties between relevant articles — it never makes an irrelevant one relevant.
    if (s > 0 && a.language === language) s += 1.5;
    return { a, s };
  }).filter((x) => x.s > 0).sort((x, y) => y.s - x.s);

  // One article per topic, preferring the user's language.
  const seen = new Set();
  const out = [];
  for (const { a } of scored) {
    if (seen.has(a.topic)) continue;
    seen.add(a.topic);
    out.push(a);
    if (out.length >= limit) break;
  }
  return out;
}

export async function retrieveDirectory(intents) {
  const cats = [...new Set(intents.flatMap((i) => INTENT_TO_CATEGORY[i] ?? []))];
  const categories = cats.length ? cats : ['ONE_STOP'];
  const services = await prisma.supportService.findMany({
    where: { isActive: true, category: { in: [...categories, 'EMERGENCY'] }, OR: [{ centerId: null }, { center: { isActive: true } }] },
    include: { center: true },
    take: 12,
  });
  return services;
}

export function formatDirectory(services) {
  if (!services.length) return 'VERIFIED DIRECTORY: (no matching entries)';
  return 'VERIFIED DIRECTORY:\n' + services.map((s) => {
    const flag = s.isDemo ? 'DEMO DATA — not a real service' : s.isVerified ? 'VERIFIED' : 'PENDING VERIFICATION';
    const c = s.center;
    return `- [${flag}] ${s.name} (${s.category})${c ? ` at ${c.name}, ${c.city}` : ''}. ${s.description}` +
      `${s.phone ? ` Phone: ${s.phone}.` : ' Phone: not available.'}${s.availability ? ` Hours: ${s.availability}.` : ''}`;
  }).join('\n');
}

export function formatKnowledge(articles) {
  if (!articles.length) return 'VERIFIED KNOWLEDGE: (none matched — say if you do not know)';
  return 'VERIFIED KNOWLEDGE:\n' + articles.map((a) => `### ${a.title} [${a.topic}/${a.language}]\n${a.content}`).join('\n\n');
}

/** All phone numbers present in the directory — used to validate model output. */
export async function knownPhoneDigits() {
  const [s, c] = await Promise.all([
    prisma.supportService.findMany({ where: { phone: { not: null } }, select: { phone: true } }),
    prisma.supportCenter.findMany({ where: { phone: { not: null } }, select: { phone: true } }),
  ]);
  return new Set([...s, ...c].map((x) => x.phone.replace(/\D/g, '')).filter(Boolean));
}
