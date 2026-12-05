// Kelela AI pipeline:
// message → validation → credential redaction → language detection → emergency detection
//         → deterministic guards (prompt injection, privacy probes, off-topic, medication requests)
//         → intent detection → reviewed retrieval (knowledge, legal articles, resources, centers, directory)
//         → LLM with the backend-managed system prompt → response validation → client
// If the provider is unavailable, the reply is assembled from the same reviewed content.
import { prisma } from '../../lib/prisma.js';
import { config } from '../../config/env.js';
import { hmac, randomToken } from '../../lib/crypto.js';
import { KELELA_SYSTEM_PROMPT, PLATFORM_CONTEXT } from './systemPrompt.js';
import { detectEmergency, redactPII, validateUserMessage } from './safety.js';
import {
  detectPromptInjection, detectPrivacyProbe, detectOffTopic, detectMedicationRequest, detectCredentialShare,
  redactCredentials, detectLanguage,
} from './guards.js';
import { detectIntents } from './intent.js';
import { retrieveKnowledge, retrieveDirectory, formatDirectory, formatKnowledge, knownPhoneDigits } from './retrieval.js';
import {
  searchLegal, formatLegal, legalSourceLabel, wantsResources, searchResources, formatResources, serialiseResource,
  wantsCenters, findCenters, formatCenters, serialiseCenter,
} from './legalRetrieval.js';
import { generate, providerName } from './provider.js';
import { validateResponse, stripUnsourcedLegal } from './validator.js';
import { STRINGS, fmt } from './strings.js';

const HISTORY_LIMIT = 10;
const MAX_TURNS_PER_CONVERSATION = 60;

export class ChatError extends Error {
  constructor(code) { super(code); this.code = code; }
}

async function loadConversation(token, userId, language) {
  if (token) {
    const conv = await prisma.aiConversation.findUnique({ where: { tokenHash: hmac(token) } });
    if (conv && conv.expiresAt > new Date() && (!conv.userId || conv.userId === userId)) return { conv, token };
  }
  const newToken = randomToken(24);
  const conv = await prisma.aiConversation.create({
    data: {
      tokenHash: hmac(newToken),
      userId: userId ?? null,
      language,
      expiresAt: new Date(Date.now() + config.ai.retentionDays * 86_400_000),
    },
  });
  return { conv, token: newToken };
}

function serviceLine(s, x) {
  const flag = x.isDemo ? ` (${s.demo})` : x.isVerified ? '' : ` (${s.pending})`;
  const label = x.center ? `${x.center.name}, ${x.center.city}` : x.name;
  return `• ${label}${x.phone ? ` — ${x.phone}` : ''}${flag}`;
}

/** Reply assembled only from reviewed content (used when the AI provider is unavailable). */
function fallbackAnswer({ s, language, articles, services, legal, resources, centers, emergency }) {
  const parts = [];
  if (emergency) parts.push(s.emergency);

  if (legal.articles.length) {
    parts.push(s.legalHeading + '\n' + legal.articles.slice(0, 2).map((a) =>
      `**${legalSourceLabel(a)}${a.articleTitle ? ` — ${a.articleTitle}` : ''}**\n${a.simplifiedExplanation ?? a.originalText.slice(0, 600)}`).join('\n\n') +
      (language !== 'en' ? `\n${s.englishOnly}` : '') + `\n\n${s.legalDisclaimer}`);
  }
  for (const p of legal.pendingRefs) parts.push(fmt(s.legalPending, { n: p.articleNumber }));
  for (const p of legal.missingRefs) parts.push(fmt(s.legalMissing, { n: p.articleNumber }));
  if (legal.asked && !legal.articles.length && !legal.pendingRefs.length && !legal.missingRefs.length) parts.push(s.legalNoneFound);

  if (articles.length && !legal.articles.length) {
    if (!emergency) parts.push(s.fallbackIntro);
    parts.push(articles.slice(0, 2).map((a) => `**${a.title}**\n${a.content}`).join('\n\n'));
  }
  if (resources.length) {
    parts.push(s.resourcesHeading + '\n' + resources.map((r) =>
      `• "${r.title}" — ${r.author}${r.contentWarning ? ` (${s.contentWarning}: ${r.contentWarning})` : ''}`).join('\n') + `\n${s.readingOptional}`);
  }
  if (centers.mode === 'none') parts.push(s.noCenter);
  else if (centers.centers.length) {
    parts.push(s.centersHeading + '\n' + centers.centers.map((c) => {
      const flag = c.isDemo ? ` (${s.demo})` : c.isVerified ? '' : ` (${s.pending})`;
      return `• ${c.name}, ${c.city}${c.distanceKm != null ? ` — ~${c.distanceKm} km` : ''}${c.phone ? ` — ${c.phone}` : ''}${flag}`;
    }).join('\n'));
    if (centers.mode === 'all') parts.push(s.askLocation);
  }
  const seenCenters = new Set();
  const listed = services.filter((x) => x.category !== 'EMERGENCY' || emergency)
    .filter((x) => !x.centerId || (!seenCenters.has(x.centerId) && seenCenters.add(x.centerId))).slice(0, 5);
  if (listed.length && !centers.centers.length) parts.push(s.servicesHeading + '\n' + listed.map((x) => serviceLine(s, x)).join('\n'));
  if (!parts.length) parts.push(s.fallbackNone);
  return parts.join('\n\n');
}

function emptyResult() {
  return { legal: { articles: [], pendingRefs: [], missingRefs: [], asked: false }, resources: [], centers: { centers: [], mode: 'skip' }, articles: [], services: [] };
}

async function saveTurn(convId, userText, reply, intent, language) {
  // Explicit timestamps: inside one transaction now() is identical for both rows, which would make
  // the user/assistant order ambiguous when history is reloaded.
  const t0 = Date.now();
  await prisma.$transaction([
    prisma.aiMessage.create({ data: { conversationId: convId, role: 'user', content: userText, intent, createdAt: new Date(t0) } }),
    prisma.aiMessage.create({ data: { conversationId: convId, role: 'assistant', content: reply, createdAt: new Date(t0 + 1) } }),
    prisma.aiConversation.update({ where: { id: convId }, data: { lastActive: new Date(), language } }),
  ]);
}

/**
 * @param {object} p
 * @param {string} p.message
 * @param {string} [p.token]      client-held conversation token
 * @param {string} [p.language]   language selected in the UI
 * @param {string} [p.userId]
 * @param {{latitude:number, longitude:number}} [p.location]  used once for proximity; never stored or logged
 * @param {string} [p.city]       manual location fallback
 */
export async function handleChat({ message, token, language = 'en', userId = null, location = null, city = null }) {
  const v = validateUserMessage(message);
  if (!v.ok) throw new ChatError(v.error);

  // Never store or forward secrets the user typed.
  const credentialShared = detectCredentialShare(v.text);
  const text = credentialShared ? redactCredentials(v.text) : v.text;

  // Mid-conversation language switching: a confidently detected language wins over the UI selection.
  const detected = detectLanguage(text);
  const lang = detected ?? language;
  const s = STRINGS[lang] ?? STRINGS.en;

  const { conv, token: convToken } = await loadConversation(token, userId, lang);
  const turnCount = await prisma.aiMessage.count({ where: { conversationId: conv.id } });
  if (turnCount >= MAX_TURNS_PER_CONVERSATION * 2) throw new ChatError('conversation_limit');

  const emergency = detectEmergency(text);
  const intents = detectIntents(text);
  if (emergency) intents.unshift('emergency', 'safety');
  const safeText = redactPII(text); // never send/store typed contact details

  const base = {
    conversationToken: convToken,
    language: lang,
    languageSwitched: lang !== language,
    emergency,
    credentialRemoved: credentialShared,
  };
  const prefix = credentialShared ? `${s.credential}\n\n` : '';

  // ── Deterministic guards (no model call) ──
  let guard = null;
  if (!emergency) {
    if (detectPromptInjection(text)) guard = 'prompt_injection';
    else if (detectPrivacyProbe(text)) guard = 'privacy';
    else if (detectMedicationRequest(text)) guard = 'medication';
    else if (detectOffTopic(text, intents)) guard = 'off_topic';
  }
  if (guard) {
    const replyText = { prompt_injection: s.injection, privacy: s.privacy, medication: s.medication, off_topic: s.offTopic }[guard];
    const centers = guard === 'medication' ? await findCenters({ text, location, city }) : { centers: [], mode: 'skip' };
    const reply = prefix + replyText;
    await saveTurn(conv.id, safeText, reply, guard, lang);
    return {
      ...base, reply, intent: guard, guard, fallback: false, provider: 'guard',
      sources: [], legalSources: [], resources: [],
      centers: centers.centers.map(serialiseCenter), needsLocation: centers.mode === 'all', services: [],
    };
  }

  // ── Retrieval ──
  const ctx = emptyResult();
  const wantCenters = wantsCenters(text, intents) || emergency;
  const wantBooks = wantsResources(text) && (intents.includes('psychological') || /book|read|resource|መጽሐፍ|መጽሓፍ|kitaaba/i.test(text));
  const [articles, services, digits, prior, legal, resources, centers] = await Promise.all([
    retrieveKnowledge({ text, intents, language: lang }),
    retrieveDirectory(intents),
    knownPhoneDigits(),
    prisma.aiMessage.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: 'desc' }, take: HISTORY_LIMIT }),
    searchLegal({ text, intents }),
    wantBooks ? searchResources({ text, language: lang }) : Promise.resolve([]),
    wantCenters ? findCenters({ text, location, city }) : Promise.resolve(ctx.centers),
  ]);
  legal.asked = legal.refs.length > 0 || legal.docs.length > 0 || intents.includes('legal');

  const system = [
    KELELA_SYSTEM_PROMPT,
    PLATFORM_CONTEXT,
    formatKnowledge(articles),
    formatLegal(legal),
    formatResources(resources),
    wantCenters ? formatCenters(centers) : '',
    formatDirectory(services),
    `RESPONSE LANGUAGE: ${s.languageName}. If the user clearly writes in another supported language, reply in that language instead.`,
    emergency ? 'ALERT: The latest message may indicate immediate danger or risk of self-harm. Follow EMERGENCY HANDLING first, calmly and briefly.' : '',
  ].filter(Boolean).join('\n\n');

  const history = [...prior.reverse().map((m) => ({ role: m.role, content: m.content })), { role: 'user', content: safeText }];

  let reply;
  let fallback = false;
  let provider = providerName();
  let validation = {};
  try {
    const raw = await generate({ system, history });
    validation = validateResponse(raw, digits, s);
    reply = validation.text;
    // Safety net: with no approved legal text in context, the model may not state what the law says.
    if (!legal.articles.length && !legal.pendingRefs.length && !legal.missingRefs.length) {
      const stripped = stripUnsourcedLegal(reply);
      if (stripped.removed) {
        validation.unsourcedLegalRemoved = stripped.removed;
        reply = `${s.legalNoneFound}

${stripped.text}`.trim();
      }
    }
  } catch (e) {
    console.warn('[ai] provider failure, using reviewed fallback:', e.message);
    fallback = true;
    provider = 'fallback';
    reply = fallbackAnswer({ s, language: lang, articles, services, legal, resources, centers, emergency });
  }
  reply = prefix + reply;

  await saveTurn(conv.id, safeText, reply, intents[0], lang);

  return {
    ...base,
    reply,
    intent: intents[0],
    guard: validation.medicationBlocked ? 'medication' : null,
    fallback,
    provider,
    sources: articles.map((a) => ({ id: a.id, title: a.title, topic: a.topic })),
    legalSources: legal.articles.map((a) => ({
      id: a.id, label: legalSourceLabel(a), articleNumber: a.articleNumber, articleTitle: a.articleTitle,
      documentTitle: a.document.title, sourceUrl: a.sourceUrl ?? a.document.sourceUrl,
    })),
    legalPending: legal.pendingRefs.map((p) => p.articleNumber),
    resources: resources.map(serialiseResource),
    centers: centers.centers.map(serialiseCenter),
    needsLocation: wantCenters && centers.mode === 'all',
    services: (() => {
      const seen = new Set();
      return services
        .filter((x) => x.category !== 'EMERGENCY' || emergency)
        .filter((x) => !x.centerId || (!seen.has(x.centerId) && seen.add(x.centerId)))
        .slice(0, 4)
        .map((x) => ({ id: x.id, name: x.center ? `${x.center.name}, ${x.center.city}` : x.name, category: x.category, phone: x.phone, isVerified: x.isVerified, isDemo: x.isDemo }));
    })(),
  };
}

export async function deleteConversation(token) {
  if (!token) return 0;
  const r = await prisma.aiConversation.deleteMany({ where: { tokenHash: hmac(token) } });
  return r.count;
}

export async function getHistory(token) {
  const conv = token && await prisma.aiConversation.findUnique({ where: { tokenHash: hmac(token) } });
  if (!conv || conv.expiresAt < new Date()) return [];
  return prisma.aiMessage.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: 'asc' }, select: { role: true, content: true, createdAt: true } });
}

export async function purgeExpiredConversations() {
  const r = await prisma.aiConversation.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return r.count;
}
