// Kelela official-knowledge retrieval: legal articles (Postgres full-text search + topic tags +
// explicit article references), psychological resources, and the One-Stop Center directory.
//
// Only reviewStatus = APPROVED content is ever returned as official. If a user asks for a specific
// article that exists but is still PENDING_REVIEW, we report that fact (so Kelela can say "not yet
// verified") but never pass the unreviewed text to the model.
//
// pgvector later: add `embedding vector(n)` to legal_articles, embed `originalText`, and merge a
// `ORDER BY embedding <=> $query` candidate list into `searchLegal` alongside the FTS candidates.
import { prisma } from '../../lib/prisma.js';
import { haversineKm } from '../../lib/geo.js';

// Words that introduce an article number, in all four languages.
const ARTICLE_REF = /(?:\barticles?|\bart\.?|አንቀጽ|አንቀፅ|ዓንቀጽ|ዓንቀፅ|\bkeewwata|\bkwt\.?)\s*(\d{1,4})(?:\s*(?:[-–]|to|and|,)\s*(\d{1,4}))?/giu;

/** Hints that point to a particular document. Keys are document slugs. */
const DOCUMENT_HINTS = {
  'fdre-constitution': ['constitution', 'ሕገ መንግሥት', 'ሕገ መንግስት', 'ህገ መንግስት', 'heera mootummaa', 'heera', 'ሕገ መንግስቲ', 'ቅዋም'],
  'criminal-code-414-2004': ['criminal code', 'criminal law', 'penal', 'crime', 'የወንጀል ሕግ', 'ወንጀል', 'seera yakkaa', 'yakka', 'ገበን', 'ሕጊ ገበን'],
  'revised-family-code': ['family code', 'family law', 'የቤተሰብ ሕግ', 'ቤተሰብ', 'seera maatii', 'maatii', 'ስድራቤት', 'ሕጊ ስድራ'],
  'labour-proclamation-1156-2019': ['labour', 'labor', 'workplace', 'at work', 'employer', 'job', 'የሥራ', 'ሥራ ቦታ', 'ስራ ቦታ', 'አሠሪ', 'hojii', 'bakka hojii', 'qacaraa', 'ስራሕ', 'ቦታ ስራሕ'],
  'anti-trafficking-proclamation-1178-2020': ['trafficking', 'smuggling', 'ሕገ ወጥ የሰዎች ዝውውር', 'ዝውውር', 'daldala namaa', 'namoota seeraan alaa', 'ምትሕልላፍ', 'ዘይሕጋዊ ስደት'],
  'national-gbv-case-management-guideline-2025': ['guideline', 'case management', 'መመሪያ', 'የጉዳይ አያያዝ', 'qajeelfama', 'bulchiinsa dhimmaa', 'መምርሒ'],
};

/** Multilingual keywords → legal topic tags (same vocabulary as the seed data). */
const TOPIC_KEYWORDS = {
  rape: ['rape', 'raped', 'አስገድዶ መድፈር', 'መድፈር', 'ተደፈርኩ', 'gudeeddii', 'gudeedame', 'ዓመጽ ጾታዊ ርክብ', 'ምድፋር'],
  sexual_violence: ['sexual violence', 'sexual assault', 'sexual abuse', 'ጾታዊ ጥቃት', 'ወሲባዊ ጥቃት', 'miidhaa saalaa', 'gocha saalaa', 'ጾታዊ ዓመጽ'],
  sexual_harassment: ['sexual harassment', 'harass', 'ጾታዊ ትንኮሳ', 'ትንኮሳ', 'dararaa saalaa', 'jeequmsa saalaa', 'ጾታዊ ምትንካፍ'],
  workplace_harassment: ['at work', 'workplace', 'my boss', 'employer', 'supervisor', 'colleague', 'ሥራ ቦታ', 'ስራ ቦታ', 'አለቃዬ', 'bakka hojii', 'hojii irratti', 'ኣብ ስራሕ', 'ሓላፊየይ'],
  domestic_violence: ['domestic violence', 'husband', 'partner', 'spouse', 'beats me', 'my wife', 'ባሌ', 'የትዳር', 'ቤት ውስጥ ጥቃት', 'abbaa manaa', 'jaalala', 'miidhaa manaa', 'ሰብኣየይ', 'ሓዳር'],
  early_marriage: ['early marriage', 'child marriage', 'underage marriage', 'married young', 'ያለ ዕድሜ ጋብቻ', 'ያለእድሜ ጋብቻ', 'የልጅነት ጋብቻ', 'heeruma daa\'immummaa', 'fuudha umurii malee', 'ኣብ ንእስነት', 'ቅድሚ ዕድመ መርዓ'],
  forced_marriage: ['forced marriage', 'forced to marry', 'marry against', 'ያለ ፍላጎቴ', 'በግዳጅ ጋብቻ', 'fuudha humnaan', 'heeruma humnaan', 'ብግዲ መርዓ', 'ብዘይ ድሌተይ'],
  marriage_consent: ['marriage consent', 'consent to marry', 'age of marriage', 'marriage age', 'የጋብቻ ዕድሜ', 'umurii fuudhaa', 'ዕድመ መርዓ'],
  abduction: ['abduct', 'kidnap', 'ጠለፋ', 'ተጠለፍኩ', 'butii', 'butame', 'ጠለፋ', 'ምጥላፍ'],
  fgm: ['fgm', 'female genital', 'circumcision', 'cutting', 'infibulation', 'ግርዛት', 'የሴት ልጅ ግርዛት', 'dhaqna qabaa', 'kittaannaa', 'ምግዛር ኣንስቲ', 'ግዝረት'],
  harmful_practices: ['harmful practice', 'harmful traditional', 'ጎጂ ልማድ', 'aadaa miidhaa', 'ጎዳኢ ልምዲ'],
  trafficking: ['trafficking', 'trafficked', 'sold me', 'forced labour', 'forced labor', 'ዝውውር', 'daldala namaa', 'ምትሕልላፍ'],
  sexual_exploitation: ['prostitution', 'sexual exploitation', 'brothel', 'ዝሙት', 'ብዝበዛ', 'saal-qunnamtii gurgurtaa', 'ምዝማዝ'],
  child_sexual_abuse: ['child abuse', 'my daughter', 'minor', 'under 18', 'under eighteen', 'girl child', 'ሕፃን', 'ልጄ', 'daa\'ima', 'intala koo', 'ቆልዓ', 'ጓለይ'],
  women_rights: ['women\'s rights', 'rights of women', 'my rights', 'women rights', 'የሴቶች መብት', 'መብቴ', 'mirga dubartootaa', 'mirga koo', 'መሰል ደቂ ኣንስትዮ', 'መሰለይ'],
  equality: ['equal', 'equality', 'እኩልነት', 'walqixxummaa', 'ማዕርነት'],
  discrimination: ['discriminat', 'አድሎ', 'loogii', 'ኣድልዎ'],
  security_of_person: ['security of person', 'right to life', 'liberty', 'የአካል ደህንነት', 'nageenya qaamaa', 'ድሕንነት ኣካል'],
  bodily_integrity: ['bodily', 'injury', 'beaten', 'physical violence', 'አካላዊ ጥቃት', 'ተደበደብኩ', 'miidhaa qaamaa', 'reebame', 'ኣካላዊ ዓመጽ'],
  degrading_treatment: ['degrading', 'inhuman', 'torture', 'cruel', 'ኢሰብአዊ', 'gara jabeessa', 'ዘይሰብኣዊ'],
  family_property: ['property', 'divorce', 'ንብረት', 'ፍቺ', 'qabeenya', 'hiikkaa', 'ንብረት', 'ፍትሕ'],
  case_management: ['case management', 'one-stop', 'one stop', 'referral', 'የጉዳይ አያያዝ', 'ሪፈራል', 'bulchiinsa dhimmaa'],
  confidentiality: ['confidential', 'privacy', 'ምስጢር', 'iccitii', 'ምስጢር'],
  victim_protection: ['victim protection', 'protect victims', 'witness protection', 'ጥበቃ', 'eegumsa', 'ሓለዋ'],
};

/** Words that indicate a legal question at all (so we don't search the law for "I can't sleep"). */
const LEGAL_CUES = ['law', 'legal', 'right', 'article', 'constitution', 'code', 'proclamation', 'crime', 'criminal', 'illegal', 'punish', 'penalt', 'court', 'police', 'guideline', 'policy',
  'ሕግ', 'ህግ', 'መብት', 'አንቀጽ', 'ወንጀል', 'ቅጣት', 'ፍርድ', 'መመሪያ', 'ፖሊሲ',
  'seera', 'mirga', 'keewwata', 'yakka', 'adabbii', 'murtii', 'qajeelfama', 'imaammata',
  'ሕጊ', 'መሰል', 'ዓንቀጽ', 'ገበን', 'መቕጻዕቲ', 'መምርሒ'];

function includesAny(lower, list) {
  return list.some((k) => lower.includes(k.toLowerCase()));
}

/** Small edit distance, used to accept common misspellings such as "consttiution". */
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const FUZZY_WORDS = { constitution: 'constitution', constitutional: 'constitution', proclamation: 'proclamation', criminal: 'criminal' };
/** Replace near-miss spellings of key legal words with the correct word. */
export function normaliseLegalSpelling(text) {
  return text.replace(/[A-Za-z]{7,16}/g, (w) => {
    const lw = w.toLowerCase();
    for (const [k, v] of Object.entries(FUZZY_WORDS)) if (lw !== k && Math.abs(lw.length - k.length) <= 2 && editDistance(lw, k) <= 2) return v;
    return w;
  });
}

export function parseArticleRefs(text) {
  const refs = new Set();
  for (const m of text.matchAll(ARTICLE_REF)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : null;
    if (b && b > a && b - a <= 10) for (let n = a; n <= b; n++) refs.add(String(n));
    else { refs.add(String(a)); if (b) refs.add(String(b)); }
  }
  return [...refs];
}

export function detectDocumentHints(text) {
  const lower = normaliseLegalSpelling(text).toLowerCase();
  return Object.entries(DOCUMENT_HINTS).filter(([, kws]) => includesAny(lower, kws)).map(([slug]) => slug);
}

/** General GBV wording ("which law covers GBV?") maps to the broad GBV topics. */
const GENERAL_GBV = ['gbv', 'gender-based violence', 'gender based violence', 'violence against women', 'violence against girls',
  'ጾታን መሰረት ያደረገ ጥቃት', 'ጾታ ተኮር ጥቃት', 'በሴቶች ላይ የሚደርስ ጥቃት', 'miidhaa saala irratti hundaa', 'miidhaa dubartoota irratti', 'ጾታዊ ዓመጽ', 'ኣብ ልዕሊ ደቂ ኣንስትዮ ዝፍጸም ዓመጽ'];
const GENERAL_GBV_TOPICS = ['women_rights', 'bodily_integrity', 'security_of_person', 'sexual_violence', 'domestic_violence', 'harmful_practices'];

export function detectLegalTopics(text) {
  const lower = normaliseLegalSpelling(text).toLowerCase();
  const found = Object.entries(TOPIC_KEYWORDS).filter(([, kws]) => includesAny(lower, kws)).map(([t]) => t);
  if (includesAny(lower, GENERAL_GBV)) for (const t of GENERAL_GBV_TOPICS) if (!found.includes(t)) found.push(t);
  return found;
}

export function isLegalQuestion(text, intents = []) {
  const lower = normaliseLegalSpelling(text).toLowerCase();
  return intents.includes('legal') || includesAny(lower, LEGAL_CUES) || includesAny(lower, GENERAL_GBV) || parseArticleRefs(text).length > 0;
}

const ARTICLE_SELECT = {
  id: true, articleNumber: true, articleTitle: true, originalText: true, simplifiedExplanation: true,
  topics: true, sourceUrl: true, reviewStatus: true,
  document: { select: { slug: true, title: true, documentType: true, proclamationNumber: true, sourceUrl: true, reviewStatus: true } },
};

const approvedWhere = { reviewStatus: 'APPROVED', document: { reviewStatus: 'APPROVED' } };

/**
 * Retrieve approved legal articles for a question.
 * Returns { articles, pendingRefs, missingRefs }:
 *   - articles: approved, ranked (explicit references first, then topic + full-text matches)
 *   - pendingRefs: explicitly requested articles that exist but are not yet approved
 *   - missingRefs: explicitly requested articles that are not in the library at all
 */
export async function searchLegal({ text, intents = [], limit = 4 }) {
  const refs = parseArticleRefs(text);
  const docs = detectDocumentHints(text);
  const topics = detectLegalTopics(text);
  if (!refs.length && !isLegalQuestion(text, intents) && !(topics.length && intents.includes('legal'))) {
    return { articles: [], pendingRefs: [], missingRefs: [], refs, docs, topics };
  }

  const scores = new Map(); // id -> score
  const bump = (id, s) => scores.set(id, (scores.get(id) ?? 0) + s);
  const pendingRefs = [];
  const missingRefs = [];

  // Document hints ("constitution", "at work" → Labour Proclamation…) only boost ranking; they
  // filter only explicit article numbers, and only when the named document is in the library.
  const knownDocs = docs.length
    ? (await prisma.legalDocument.findMany({ where: { slug: { in: docs } }, select: { slug: true } })).map((d) => d.slug)
    : [];
  const boostDoc = (id, slug) => { if (knownDocs.includes(slug)) bump(id, 4); };

  // 1. Explicit article references ("Article 35 of the Constitution").
  if (refs.length) {
    // "Article 14" also matches provisions stored per sub-article, e.g. "14(1)" or "14(2)(h)".
    const where = {
      OR: refs.flatMap((r) => [{ articleNumber: r }, { articleNumber: { startsWith: `${r}(` } }]),
      ...(knownDocs.length ? { document: { slug: { in: knownDocs } } } : {}),
    };
    const all = await prisma.legalArticle.findMany({ where, select: ARTICLE_SELECT });
    for (const r of refs) {
      const hits = all.filter((a) => a.articleNumber === r || a.articleNumber.startsWith(`${r}(`));
      const approved = hits.filter((a) => a.reviewStatus === 'APPROVED' && a.document.reviewStatus === 'APPROVED');
      if (approved.length) approved.forEach((a) => bump(a.id, 20));
      else if (hits.length) pendingRefs.push({ articleNumber: r, documents: [...new Set(hits.map((h) => h.document.title))] });
      else missingRefs.push({ articleNumber: r, documents: docs });
    }
  }

  // When the user names specific article numbers, answer only about those (never substitute others).
  const explicitOnly = refs.length > 0;

  // 2. Topic tags.
  if (topics.length && !explicitOnly) {
    const byTopic = await prisma.legalArticle.findMany({
      where: { ...approvedWhere, topics: { hasSome: topics } },
      select: { id: true, topics: true, document: { select: { slug: true } } }, take: 60,
    });
    for (const a of byTopic) {
      bump(a.id, 3 * a.topics.filter((t) => topics.includes(t)).length);
      boostDoc(a.id, a.document.slug);
    }
  }

  // 3. Full-text search over the English legal text: any of the question's words (OR), ranked.
  //    Parameterised; the expression matches the GIN index from the migration.
  const words = [...new Set(text.toLowerCase().match(/[a-z]{3,}/g) ?? [])].slice(0, 30);
  if (words.length && !explicitOnly) {
    const query = words.join(' or ');
    const rows = await prisma.$queryRaw`
      SELECT a.id, d.slug, ts_rank(
        to_tsvector('english', coalesce(a.article_title, '') || ' ' || a.original_text || ' ' || coalesce(a.simplified_explanation, '')),
        websearch_to_tsquery('english', ${query})) AS rank
      FROM legal_articles a JOIN legal_documents d ON d.id = a.document_id
      WHERE a.review_status = 'APPROVED' AND d.review_status = 'APPROVED'
        AND to_tsvector('english', coalesce(a.article_title, '') || ' ' || a.original_text || ' ' || coalesce(a.simplified_explanation, ''))
            @@ websearch_to_tsquery('english', ${query})
      ORDER BY rank DESC LIMIT 10`;
    for (const r of rows) {
      bump(r.id, Math.min(Number(r.rank) * 20, 4));
      boostDoc(r.id, r.slug);
    }
  }

  // 4. A document was named but nothing specific matched: show some of its approved items.
  if (!scores.size && knownDocs.length && !refs.length) {
    const some = await prisma.legalArticle.findMany({ where: { ...approvedWhere, document: { reviewStatus: 'APPROVED', slug: { in: knownDocs } } }, select: { id: true }, take: 3 });
    some.forEach((a) => bump(a.id, 1));
  }

  // Weak full-text-only matches (score < 1.5) are noise; drop them.
  const ids = [...scores.entries()].filter(([, s]) => s >= 1.5).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
  const rows = ids.length ? await prisma.legalArticle.findMany({ where: { id: { in: ids } }, select: ARTICLE_SELECT }) : [];
  const articles = ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean);
  return { articles, pendingRefs, missingRefs, refs, docs, topics };
}

export function legalSourceLabel(a) {
  const d = a.document;
  const num = d.proclamationNumber ? ` (Proclamation No. ${d.proclamationNumber})` : '';
  // Numbered provisions ("35", "2(11)") read as "Article …"; other locators ("section 3.2", "announcement") as written.
  const unit = /^\d/.test(a.articleNumber) && !['GUIDELINE', 'POLICY', 'STRATEGY', 'ROADMAP'].includes(d.documentType) ? `Article ${a.articleNumber}` : a.articleNumber;
  return `${d.title}${num}, ${unit}`;
}

const MAX_TEXT = 1400;
export function formatLegal({ articles, pendingRefs, missingRefs, asked }) {
  const parts = [];
  if (asked && !articles.length && !pendingRefs.length && !missingRefs.length) {
    return 'NO VERIFIED LEGAL SOURCES were found for this question. Do NOT say what any Ethiopian law, code, proclamation, constitution or article says, ' +
      'and do NOT say that something is legal, illegal, a crime or punishable — not even from general knowledge. Say plainly that you do not have a reviewed ' +
      'legal source for this yet, then give practical, non-legal next steps and recommend the One-Stop Center legal desk or a qualified lawyer.';
  }
  if (articles.length) {
    parts.push('VERIFIED LEGAL SOURCES (approved by a Kelela legal reviewer; quote or paraphrase only these, cite the source label):\n' +
      articles.map((a) => {
        const t = a.originalText.length > MAX_TEXT ? a.originalText.slice(0, MAX_TEXT) + ' […]' : a.originalText;
        return `### [${legalSourceLabel(a)}] ${a.articleTitle ?? ''}\nOFFICIAL ENGLISH TEXT: ${t}` +
          (a.simplifiedExplanation ? `\nREVIEWED PLAIN-LANGUAGE SUMMARY: ${a.simplifiedExplanation}` : '');
      }).join('\n\n'));
  }
  if (pendingRefs.length) {
    parts.push('NOT YET VERIFIED: ' + pendingRefs.map((p) => `Article ${p.articleNumber} (${p.documents.join(', ')})`).join('; ') +
      ' — in the library but not yet approved by a legal reviewer. Say so; do not state its content.');
  }
  if (missingRefs.length) {
    parts.push('NOT IN LIBRARY: ' + missingRefs.map((p) => `Article ${p.articleNumber}`).join(', ') +
      ' — not in the verified library. Say you do not have verified text for it; do not guess its content.');
  }
  if (!parts.length) return '';
  parts.push('Legal translations you give are unofficial explanations, not official legal text. Recommend a qualified lawyer or the One-Stop Center legal desk for advice on a specific situation.');
  return parts.join('\n\n');
}

// ───────────────────────────── Psychological resources ─────────────────────────────

const BOOK_CUES = ['book', 'read', 'resource', 'recommend', 'workbook', 'guide', 'material', 'learn more about trauma',
  'መጽሐፍ', 'መፅሐፍ', 'ማንበብ', 'ንባብ', 'kitaaba', 'dubbisuu', 'qabeenya', 'መጽሓፍ', 'ምንባብ'];
const AVOID_HEAVY = ['cannot handle reading', "can't handle reading", 'too difficult to read', 'difficult material', 'too heavy', 'not ready to read', 'ማንበብ አልችልም', 'dubbisuu hin danda'];

export function wantsResources(text) {
  const lower = text.toLowerCase();
  return includesAny(lower, BOOK_CUES) || includesAny(lower, AVOID_HEAVY);
}

export async function searchResources({ text, language, limit = 3 }) {
  const lower = text.toLowerCase();
  const gentle = includesAny(lower, AVOID_HEAVY);
  const all = await prisma.psychologicalResource.findMany({ where: { reviewStatus: 'APPROVED' } });
  const ranked = all.map((r) => {
    let s = 0;
    if (r.suitableAudience === 'survivors' || r.suitableAudience === 'general') s += 2;
    if (r.language === language || r.officialTranslations.includes(language)) s += 2;
    if (/trauma|afraid|fear|ptsd|ፍርሃት|sodaa|ፍርሒ/.test(lower) && r.topic === 'trauma_understanding') s += 3;
    if (/stress|worr|sleep|anx|ጭንቀት|dhiphina|ጭንቐት/.test(lower) && r.topic === 'stress_management') s += 3;
    if (/workbook|exercise|self.?help|practical/.test(lower) && (r.topic === 'self_help' || r.resourceType === 'WORKBOOK')) s += 3;
    if (r.suitableAudience === 'health_workers') s -= 3;
    if (gentle) s += r.contentWarning ? -5 : 4; // prefer lighter material when asked
    return { r, s };
  }).sort((a, b) => b.s - a.s);
  return ranked.filter((x) => x.s > -2).slice(0, limit).map((x) => x.r);
}

export function formatResources(resources) {
  if (!resources.length) return '';
  return 'APPROVED EDUCATIONAL RESOURCES (optional reading; only these may be recommended; never invent others):\n' + resources.map((r) =>
    `- "${r.title}" by ${r.author}${r.publicationYear ? ` (${r.publisher ?? ''}${r.publisher ? ', ' : ''}${r.publicationYear})` : ''}. ${r.description}` +
    `${r.contentWarning ? ` CONTENT WARNING: ${r.contentWarning}` : ''}` +
    ` Languages officially available: ${[r.language, ...r.officialTranslations].join(', ')}.`).join('\n') +
    '\nSay reading is optional, books do not replace professional support, and mention content warnings.';
}

export function serialiseResource(r) {
  return {
    id: r.id, title: r.title, author: r.author, description: r.description, resourceType: r.resourceType,
    publisher: r.publisher, publicationYear: r.publicationYear, accessUrl: r.accessUrl, sourceUrl: r.sourceUrl,
    contentWarning: r.contentWarning, languages: [r.language, ...r.officialTranslations],
  };
}

// ───────────────────────────── One-Stop Centers ─────────────────────────────

const CENTER_CUES = ['nearest', 'near me', 'nearby', 'closest', 'one-stop', 'one stop', 'center', 'centre', 'where can i go', 'where is', 'address', 'directions',
  'ቅርብ', 'ማዕከል', 'የት ነው', 'አድራሻ', 'dhiyoo', 'giddugala', 'eessa', 'teessoo', 'ቀረባ', 'ማእከል', 'ኣበይ', 'ኣድራሻ'];

export function wantsCenters(text, intents = []) {
  return intents.includes('support_directory') || includesAny(text.toLowerCase(), CENTER_CUES);
}

/**
 * Centers for the chat. `location` is used only for this calculation and is never stored or logged.
 * Returns { centers, mode } where mode is 'distance' | 'city' | 'all' | 'none'.
 */
export async function findCenters({ text = '', location = null, city = null, limit = 3 }) {
  const all = await prisma.supportCenter.findMany({
    where: { isActive: true },
    include: { services: { where: { isActive: true }, select: { category: true, name: true, phone: true, isVerified: true, isDemo: true } } },
  });
  if (!all.length) return { centers: [], mode: 'none' };
  if (location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude)) {
    const withD = all.filter((c) => c.latitude != null && c.longitude != null)
      .map((c) => ({ ...c, distanceKm: Math.round(haversineKm({ lat: location.latitude, lng: location.longitude }, { lat: c.latitude, lng: c.longitude }) * 10) / 10 }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
    if (withD.length) return { centers: withD.slice(0, limit), mode: 'distance' };
  }
  const lower = text.toLowerCase();
  const wanted = (city ?? '').toLowerCase().trim();
  const byCity = all.filter((c) => (wanted && c.city.toLowerCase() === wanted) || lower.includes(c.city.toLowerCase()) || cityAliases(c.city).some((a) => lower.includes(a)));
  if (byCity.length) return { centers: byCity.slice(0, limit), mode: 'city' };
  if (wanted) return { centers: [], mode: 'none', city: wanted };
  return { centers: all.slice(0, limit), mode: 'all' };
}

function cityAliases(city) {
  const c = city.toLowerCase();
  if (c === 'adama') return ['nazret', 'nazreth', 'አዳማ', 'ናዝሬት', 'ኣዳማ'];
  return [];
}

export function formatCenters({ centers, mode, city }) {
  if (mode === 'none') return `ONE-STOP CENTERS: no active center is in the directory${city ? ` for "${city}"` : ''}. Say honestly that no verified center is listed there yet; do not name any.`;
  if (!centers.length) return '';
  return `ONE-STOP CENTERS (from the Kelela directory; ${mode === 'distance' ? 'sorted by straight-line distance from the location the user chose to share' : 'the user has not shared a location — offer the "Use my location" button or ask for their city'}):\n` +
    centers.map((c) => {
      const flag = c.isDemo ? 'DEMO DATA — fictional, not a real center' : c.isVerified ? `VERIFIED${c.lastVerifiedAt ? ` on ${c.lastVerifiedAt.toISOString().slice(0, 10)}` : ''}` : 'PENDING VERIFICATION';
      const services = [...new Set(c.services.map((s) => s.category))].join(', ') || 'not listed';
      return `- [${flag}] ${c.name}, ${c.city}, ${c.region}.${c.address ? ` Address: ${c.address}.` : ''}${c.phone ? ` Phone: ${c.phone}.` : ' Phone: not in directory.'}` +
        `${c.hours ? ` Hours: ${c.hours}.` : ''} Services: ${services}.${c.distanceKm != null ? ` About ${c.distanceKm} km away.` : ''}`;
    }).join('\n');
}

export function serialiseCenter(c) {
  return {
    id: c.id, name: c.name, city: c.city, region: c.region, address: c.address, phone: c.phone, email: c.email, hours: c.hours,
    isVerified: c.isVerified, isDemo: c.isDemo, lastVerifiedAt: c.lastVerifiedAt,
    distanceKm: c.distanceKm ?? null,
    services: [...new Set(c.services.map((s) => s.category))],
    directionsUrl: c.latitude != null && c.longitude != null
      ? `https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=17/${c.latitude}/${c.longitude}` : null,
  };
}
