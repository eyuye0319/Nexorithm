// Shared test fixtures: a fresh database state, fictional accounts, and login helpers.
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { testOutbox } from '../src/lib/mailer.js';
import { hashPassword } from '../src/routes/auth.js';

export const app = createApp();
export const PASSWORD = 'Test-Password-2026';
export const H = { 'X-SafeHer-Request': '1' };

const TABLES = [
  'ai_messages', 'ai_conversations', 'messages', 'conversations', 'notifications', 'status_events',
  'legal_case_details', 'healthcare_case_details', 'psychological_case_details', 'case_assignments',
  'incident_evidence', 'survivor_consents', 'incident_locations', 'incident_contacts', 'emergency_requests',
  'incidents', 'knowledge_articles', 'legal_articles', 'legal_documents', 'psychological_resources', 'support_services', 'administrator_profiles', 'survivor_profiles',
  'sessions', 'login_challenges', 'password_reset_tokens', 'privacy_incidents', 'contact_messages',
  'support_centers', 'users', 'audit_logs',
];

/** Reset DB (TRUNCATE bypasses the row-level audit trigger; this is the test DB only). */
export async function resetDb() {
  if (!process.env.DATABASE_URL.includes('_test')) throw new Error('Refusing to reset a non-test database');
  await prisma.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} CASCADE`);
  testOutbox.length = 0;

  const center = await prisma.supportCenter.create({ data: { name: 'Test Center (DEMO)', city: 'Adama', region: 'Oromia', latitude: 8.54, longitude: 39.27, isDemo: true } });
  await prisma.supportService.create({ data: { category: 'EMERGENCY', name: 'Police (test)', phone: '991', description: 'test', isVerified: true } });
  await prisma.supportService.create({ data: { centerId: center.id, category: 'LEGAL', name: 'Legal desk (DEMO)', description: 'test', isDemo: true } });
  await prisma.knowledgeArticle.create({ data: { topic: 'legal', language: 'en', title: 'Legal support options', content: 'You can request legal support.', keywords: ['lawyer', 'legal'] } });
  await prisma.knowledgeArticle.create({ data: { topic: 'legal', language: 'am', title: 'የሕግ ድጋፍ', content: 'የሕግ ድጋፍ መጠየቅ ይችላሉ።', keywords: ['ሕግ', 'ጠበቃ'] } });

  const pw = await hashPassword(PASSWORD);
  const mk = (email, role, department, fullName) => prisma.user.create({
    data: {
      email, role, passwordHash: pw,
      ...(role === 'SURVIVOR'
        ? { survivorProfile: { create: { displayName: fullName, termsAcceptedAt: new Date(), privacyVersion: 'test' } } }
        : { adminProfile: { create: { fullName, department } } }),
    },
  });
  const users = {
    superAdmin: await mk('super@test.local', 'SUPER_ADMIN', null, 'Coordinator'),
    legal: await mk('legal@test.local', 'LEGAL_ADMIN', 'LEGAL', 'Legal One'),
    legal2: await mk('legal2@test.local', 'LEGAL_ADMIN', 'LEGAL', 'Legal Two'),
    medical: await mk('medical@test.local', 'MEDICAL_ADMIN', 'HEALTHCARE', 'Medic'),
    psych: await mk('psych@test.local', 'PSYCH_ADMIN', 'PSYCHOLOGICAL', 'Counsellor'),
    survivorA: await mk('a@test.local', 'SURVIVOR', null, 'A'),
    survivorB: await mk('b@test.local', 'SURVIVOR', null, 'B'),
  };
  return { center, users };
}

export function lastCode(email) {
  const m = [...testOutbox].reverse().find((x) => x.to === email && /sign-in code is: ([A-Z0-9]{8})/.test(x.text));
  return m && m.text.match(/sign-in code is: ([A-Z0-9]{8})/)[1];
}

/** Full 2-step login. Returns a supertest agent carrying the session cookie. */
export async function login(email, password = PASSWORD) {
  const agent = request.agent(app);
  const r1 = await agent.post('/api/auth/login').set(H).send({ email, password });
  if (r1.status !== 200) throw new Error(`login failed ${r1.status} ${JSON.stringify(r1.body)}`);
  const r2 = await agent.post('/api/auth/verify').set(H).send({ challengeId: r1.body.challengeId, code: lastCode(email) });
  if (r2.status !== 200) throw new Error(`verify failed ${r2.status} ${JSON.stringify(r2.body)}`);
  return agent;
}

// 1x1 PNG
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export function reportPayload(overrides = {}) {
  return {
    type: 'PHYSICAL', category: 'sexual_harassment', incidentDate: '2026-11-20', incidentTime: 'evening',
    locationText: 'Near the market', description: 'Someone harassed me repeatedly near the market.',
    anonymous: true, linkToAccount: false,
    contact: { name: '', method: 'none', value: '', safeToContact: true },
    needs: { legal: true, healthcare: true, psychological: false, protection: false },
    consent: { process: true, shareLegal: true, shareHealthcare: false, sharePsych: false, contact: false, location: false },
    language: 'en',
    ...overrides,
  };
}

/** agent: a logged-in supertest agent, or null for an anonymous request. */
export async function submitReport(agent, payload, files = []) {
  let req = (agent ?? request(app)).post('/api/reports').set(H).field('data', JSON.stringify(payload));
  for (const f of files) req = req.attach('evidence', f.buffer, { filename: f.name, contentType: f.type });
  return req;
}

export { prisma, request, testOutbox };
