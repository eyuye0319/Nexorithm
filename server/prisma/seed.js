// SafeHer seed — ALL PEOPLE, ACCOUNTS AND CENTERS BELOW ARE FICTIONAL DEMO DATA.
// Nothing here represents a real organisation, partnership, or verified contact detail.
// Before any real deployment: replace demo centers/services with verified data via the Super Admin
// "Directory" screen, set isVerified only after confirming details, and remove demo accounts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { ingestKnowledge } from './ingest.js';

const prisma = new PrismaClient();
const here = path.dirname(fileURLToPath(import.meta.url));

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'SafeHer-Demo-2026';
if (process.env.NODE_ENV === 'production' && !process.env.SEED_DEMO_PASSWORD) {
  console.error('Refusing to seed demo accounts in production without SEED_DEMO_PASSWORD.');
  process.exit(1);
}
const hash = (pw) => argon2.hash(pw, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });

async function upsertUser({ email, role, fullName, department, title, centerId, preferredLanguage = 'en' }) {
  const passwordHash = await hash(DEMO_PASSWORD);
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email, role, passwordHash, preferredLanguage,
      adminProfile: role === 'SURVIVOR' ? undefined : { create: { fullName, department, title, supportCenterId: centerId } },
      survivorProfile: role === 'SURVIVOR' ? { create: { displayName: fullName, termsAcceptedAt: new Date(), privacyVersion: '2026-12-v1' } } : undefined,
    },
  });
}

async function main() {
  // ─── Demo One-Stop Center (Adama) ───
  let center = await prisma.supportCenter.findFirst({ where: { name: 'Kelela One-Stop Center (DEMO)' } });
  if (!center) {
    center = await prisma.supportCenter.create({
      data: {
        name: 'Kelela One-Stop Center (DEMO)',
        city: 'Adama',
        region: 'Oromia',
        address: 'Demonstration entry — real address to be verified by the Super Admin',
        phone: null,
        email: null,
        hours: 'Demonstration entry — hours to be verified',
        // Approximate Adama city-centre coordinates for distance demo only (not a facility location).
        latitude: 8.54,
        longitude: 39.27,
        isVerified: false,
        isDemo: true,
      },
    });
    const services = [
      ['ONE_STOP', 'One-Stop Center coordination (DEMO)', 'Coordinates legal, healthcare and psychological support for survivors in one place. Demonstration entry.'],
      ['LEGAL', 'Legal support desk (DEMO)', 'Explains legal options and supports survivors who choose to take legal action. Demonstration entry.'],
      ['HEALTHCARE', 'Healthcare unit (DEMO)', 'Medical care after violence, including treatment of injuries and preventive care. Demonstration entry.'],
      ['PSYCHOLOGICAL', 'Psychosocial support (DEMO)', 'Counselling and emotional support from trained staff. Demonstration entry.'],
      ['PROTECTION', 'Protection and safe referral (DEMO)', 'Safety planning and referral to protection services. Demonstration entry.'],
    ];
    for (const [category, name, description] of services) {
      await prisma.supportService.create({ data: { centerId: center.id, category, name, description, isDemo: true, isVerified: false, availability: 'To be verified' } });
    }
  }

  // The demo center stays for the fictional demo accounts but is hidden from the public directory.
  await prisma.supportCenter.update({ where: { id: center.id }, data: { isActive: false } });

  // ─── Publicly reported GBV One-Stop Centers (PENDING VERIFICATION, no phone numbers) ───
  const oneStop = JSON.parse(fs.readFileSync(path.join(here, 'seed-data', 'onestop-centers.json'), 'utf8'));
  for (const c of oneStop.centers) {
    if (await prisma.supportCenter.findFirst({ where: { name: c.name } })) continue;
    await prisma.supportCenter.create({
      data: {
        name: c.name, city: c.city, region: c.region,
        address: null, phone: null, email: null, hours: null,
        latitude: c.latitude, longitude: c.longitude,
        isVerified: false, isDemo: false,
        verificationNote: `Publicly reported One-Stop Center (source: ${c.source}). Details not yet confirmed with the facility.`,
        services: { create: [
          { category: 'ONE_STOP', name: 'GBV One-Stop Center', description: 'Publicly reported to support survivors of gender-based violence. Services and hours to be confirmed with the facility.', isDemo: false, isVerified: false, availability: 'To be verified' },
          { category: 'HEALTHCARE', name: 'Hospital medical care', description: 'Hospital-based medical care. Details to be confirmed with the facility.', isDemo: false, isVerified: false, availability: 'To be verified' },
        ] },
      },
    });
  }

  // National emergency short codes: widely published, but NOT yet verified by Kelela administrators.
  const emergencyNumbers = [
    ['Police emergency line (national)', '991'],
    ['Ambulance (national)', '907'],
  ];
  for (const [name, phone] of emergencyNumbers) {
    const exists = await prisma.supportService.findFirst({ where: { name } });
    if (!exists) {
      await prisma.supportService.create({
        data: {
          category: 'EMERGENCY', name, phone, isDemo: false, isVerified: false,
          description: 'Widely published national emergency number. Pending confirmation by Kelela administrators before launch.',
          availability: '24 hours (to be confirmed)',
        },
      });
    }
  }

  // ─── Demo accounts (fictional) ───
  const superAdmin = await upsertUser({ email: 'superadmin@safeher.demo', role: 'SUPER_ADMIN', fullName: 'Demo Coordinator', department: null, title: 'One-Stop Center Coordinator (fictional)', centerId: center.id });
  await upsertUser({ email: 'legal@safeher.demo', role: 'LEGAL_ADMIN', fullName: 'Demo Legal Officer', department: 'LEGAL', title: 'Legal officer (fictional)', centerId: center.id });
  await upsertUser({ email: 'health@safeher.demo', role: 'MEDICAL_ADMIN', fullName: 'Demo Health Officer', department: 'HEALTHCARE', title: 'Health officer (fictional)', centerId: center.id });
  await upsertUser({ email: 'psych@safeher.demo', role: 'PSYCH_ADMIN', fullName: 'Demo Counsellor', department: 'PSYCHOLOGICAL', title: 'Counsellor (fictional)', centerId: center.id });
  await upsertUser({ email: 'survivor@safeher.demo', role: 'SURVIVOR', fullName: 'Demo User' });

  // ─── Verified knowledge base (general guidance; to be reviewed by the center's professionals) ───
  for (const lang of ['en', 'am', 'om', 'ti']) {
    const file = path.join(here, 'seed-data', `knowledge.${lang}.json`);
    if (!fs.existsSync(file)) continue;
    const articles = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const a of articles) {
      const existing = await prisma.knowledgeArticle.findFirst({ where: { topic: a.topic, language: lang } });
      const data = {
        topic: a.topic, language: lang, title: a.title, content: a.content, keywords: a.keywords ?? [],
        isVerified: true, reviewStatus: 'APPROVED', reviewedAt: new Date(), updatedById: superAdmin.id,
        source: 'Kelela starter guidance written for the hackathon demo. Must be re-reviewed by the One-Stop Center professionals before launch.',
      };
      if (existing) await prisma.knowledgeArticle.update({ where: { id: existing.id }, data });
      else await prisma.knowledgeArticle.create({ data });
    }
    console.log(`  knowledge: ${articles.length} articles (${lang})`);
  }

  // ─── Official legal texts and psychological resources (imported as PENDING_REVIEW) ───
  await ingestKnowledge(prisma);

  console.log('\nSeed complete. DEMO accounts (fictional) — password:', process.env.SEED_DEMO_PASSWORD ? '(from SEED_DEMO_PASSWORD)' : DEMO_PASSWORD);
  console.log('  superadmin@safeher.demo · legal@safeher.demo · health@safeher.demo · psych@safeher.demo · survivor@safeher.demo');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
