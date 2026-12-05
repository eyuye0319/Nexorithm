# Kelela — AI-Powered GBV Reporting and Survivor Support Platform

**Her Safety. Her Voice. Her Future.**
Built by **Team NEXORITHM** for the BRUH-ENAT Women's Tech Innovation Hackathon · Ethiopia

*Kelela* (ከለላ) means *shelter* or *protection* in Amharic. Kelela is a web platform where women experiencing gender-based violence (GBV) can:

- **Report** online or physical harassment, with or without giving their name, on one short page.
- **Attach evidence** (photos, PDFs, audio, or a voice note recorded in the browser). Files are encrypted when stored.
- **Choose the support they want**: legal, healthcare, psychological or protection. Each department sees only what she agreed to share.
- **Talk to Kelela AI**, a multilingual assistant for rights, wellbeing, health information and finding support. See [docs/KELELA.md](docs/KELELA.md).
- **Send a one-tap SOS** that alerts the coordinator straight away, with her location only if she allows it.
- **Track her case** with a private reference number and code, and message the One-Stop Center coordinator.

The platform works in **English, Amharic (አማርኛ), Afaan Oromoo and Tigrinya (ትግርኛ)**.

Every part of the system is built around **consent, least privilege and accountability**. Access rules are enforced on the server, not by hiding buttons.

> ⚠️ **Demo data.** Every person, account and support center in the seed data is **fictional**. Kelela does not invent organisations, phone numbers, laws or partnerships. Directory entries are labelled *Demo data*, *Pending verification* or *Verified*. The two national emergency short codes in the seed (991 and 907) are widely published, but they stay marked **pending verification** until an administrator confirms them.

---

## Contents

1. [Screens and user journeys](#1-screens-and-user-journeys)
2. [Architecture](#2-architecture)
3. [Who can see what](#3-who-can-see-what)
4. [Features in detail](#4-features-in-detail)
5. [Getting started (local development)](#5-getting-started-local-development)
6. [Configuration (`.env`)](#6-configuration-env)
7. [Kelela AI and Gemini](#7-kelela-ai-and-gemini)
8. [Database](#8-database)
9. [Testing](#9-testing)
10. [Production deployment](#10-production-deployment)
11. [Security and privacy](#11-security-and-privacy)
12. [Project status: what is done and what is not](#12-project-status-what-is-done-and-what-is-not)
13. [Project structure](#13-project-structure)
14. [API](#14-api)

---

## 1. Screens and user journeys

### Public site (no account needed)

| Page | Path | What it does |
|---|---|---|
| Home | `/` | Short hero with the two main actions (Report, Talk to Kelela AI), the services, how Kelela works, and privacy promises. |
| Report | `/report` | One-page report form (see [§4.1](#41-reporting)). Ends with a reference number and a private tracking code. |
| Kelela AI | `/chat` | Full-page chat. A floating **Ask Kelela** button opens the same chat on every page. |
| Support | `/support` | Directory of support centers: search, city, type of service, and **Near me** (asks for location permission first). |
| Track report | `/track` | Enter the reference number and tracking code to see progress and message the coordinator, without an account. |
| About | `/about` | What Kelela is, what the name means, the mission and values. |
| Contact | `/contact` | Shortcuts to Kelela AI, Report and Emergency, plus a message form that only Kelela administrators read. |
| Privacy | `/privacy` | Plain-language privacy information. |

Always in the top bar:

- **Emergency help**: the one-tap SOS (see [§4.3](#43-one-tap-emergency-sos)).
- **Quick exit**: an eye icon that leaves the site at once. Pressing **Esc twice** does the same. It replaces the current page so the Back button does not return to Kelela, and it clears session storage.
- **Language picker**: English, አማርኛ, Afaan Oromoo, ትግርኛ.

### Signed-in areas

| Role | Area | Main screens |
|---|---|---|
| Survivor | `/dashboard` | Her reports, a progress tracker for each department, timeline, messages, notifications, emergency requests, profile, language, password. |
| Super Admin (One-Stop Center coordinator) | `/admin` | Overview, report queue, case coordination, emergencies, administrator accounts, audit log, privacy incidents, support directory, AI knowledge base, contact inbox. |
| Legal, Healthcare and Psychological admins | `/department` | Only their own assigned cases, their own notes, status updates, granted evidence, a channel to the coordinator, and the content-review screen for Kelela AI. |

---

## 2. Architecture

```
client/   React 19 + Vite 6 + Tailwind CSS v4 + React Router 7 + Lucide icons
   │      (contains no secrets and no AI keys)
   │  same-origin /api   (Vite proxy in development; Express serves client/dist in production)
   ▼
server/   Node.js + Express 4 REST API (ES modules)
   ├─ middleware/   auth (JWT in an httpOnly cookie + database session), role gates,
   │                CSRF guard, rate limits, request validation (zod), error handling
   ├─ services/
   │   ├─ access.js           object-level authorisation and need-to-know data shaping
   │   ├─ cases.js            case status history
   │   ├─ evidenceStorage.js  file-type check by content, AES-256-GCM at rest, 60 s single-use view tokens
   │   ├─ audit.js            append-only audit trail
   │   ├─ notifications.js    stores a type and parameters only (translated on the client; no GBV details)
   │   └─ ai/                 system prompt · safety · intent · guards · retrieval (RAG) ·
   │                          legal retrieval · provider (Gemini) · output validator
   ├─ routes/       auth, reports, evidence, emergency, chat, support, messages,
   │                notifications, department, content, admin/*
   ├─ prisma/       schema, migrations (including the audit-log immutability trigger),
   │                seed data and legal-text import
   └─ scripts/      check-ai.js (one-request Gemini connection check)
   ▼
PostgreSQL 14+ (developed on PostgreSQL 18; Neon supported)
```

The frontend never talks to the AI provider. Every Kelela AI request goes through the backend pipeline, and the system prompt and API key stay on the server.

---

## 3. Who can see what

These rules are enforced on the backend for every query. A user who is not allowed to see a record gets a 404, so they cannot even learn that it exists.

| Data | Survivor | Super Admin (coordinator) | Assigned department admin | Other admins |
|---|---|---|---|---|
| Her own report status and progress for each department | ✅ | ✅ | own department only | ❌ (404) |
| Narrative (incident description) | ✅ | ✅ | only if she agreed to share it with **that** department | ❌ |
| Identity, contact details, GPS location | ✅ | ✅ (every view audited) | ❌ never | ❌ |
| Legal, healthcare and psychological case notes | ❌ | ❌ (least privilege) | **own department's notes only** | ❌ |
| Evidence | — | view only, audited | view only, when a **grant with a documented purpose** exists **and** she consented | ❌ |
| Evidence download or export | — | ❌ no endpoint exists | ❌ | ❌ |

Roles are never trusted from the browser. The server reads the role from the database session on every request.

---

## 4. Features in detail

### 4.1 Reporting

The report is **one page**, designed to be quick to finish under stress:

1. **Type**: physical or online harassment.
2. **What happened**: a text box, with **Record** (voice note in the browser) and **Add proof** (up to 6 files: images, PDF, audio; up to 15 MB each by default). File types are checked by their contents, not their names.
3. **Category and when**: today, yesterday, or an earlier date.
4. **Where**: area and time for physical incidents, or platform for online ones. **Share my location** is optional and asks for permission each time.
5. **Support needed**: a dropdown with legal, healthcare, psychological and protection support. One checkbox controls whether the full story is shared with the departments she picks.
6. **Identity and contact options** (collapsed by default): stay anonymous or give a name, and choose how, or whether, the coordinator may contact her. The default is *no contact*.
7. **Consent**, then **Get my case code**.

She receives a **reference number** and a **private tracking code**. The code is stored only as an HMAC, so it cannot be read back from the database. Consent is stored per department, and each department's involvement follows exactly what she chose.

### 4.2 Tracking and messages

- **Anonymous tracking** at `/track` with the reference number and tracking code: progress for each department, updates from the coordinator, and two-way messages.
- Signed-in survivors see the same information on their dashboard, with notifications.
- Notifications contain only a type and a reference, never details of the incident.

### 4.3 One-tap emergency (SOS)

Designed for someone who has no time to type:

1. She taps **Emergency help**. A 3-second countdown starts, which she can cancel. The browser asks for her location at the same moment.
2. When the countdown ends, the alert goes to the Super Admin immediately. She doesn't need to fill anything in.
3. If she allowed location, it is attached as soon as the browser provides it. She can switch it off with **Don't share**.
4. The confirmation screen shows emergency call buttons, a reference number and code, an optional **Add details** section, and **Cancel request**.

Location and extra details are attached through `POST /api/emergency/track/update`, authorised by the alert's reference number and private code. Location is never collected without browser permission.

> Kelela is **not an emergency dispatch service**, and the interface says so. The alert reaches the One-Stop Center coordinator, who coordinates a response.

### 4.4 Kelela AI

Full specification: [docs/KELELA.md](docs/KELELA.md).

- **Where:** a floating chat on every page plus the full `/chat` page; answers in the selected language; voice input and read-aloud where the browser supports them, with typing as the fallback.
- **Legal information:** retrieved from imported texts of the Constitution, Criminal Code, Family Code, Labour Proclamation and Anti-Trafficking Proclamation. Every text stays **pending legal review** until a Legal admin approves it. Kelela never invents articles, punishments or procedures:
  - When no approved source matches, a safety net removes any legal claims from the answer and says so.
- **Wellbeing:** emotional support and approved book and resource suggestions. It **never prescribes medicine or gives a diagnosis**; guards check both the question and the answer.
- **Support centers:** finds centers by city, or by location if she agrees to share it. It only gives phone numbers that are in the directory.
- **Safety:**
  - Detects emergencies and self-harm in four languages.
  - Removes emails and phone numbers before anything is sent to the provider or stored.
  - Gives fixed replies for prompt injection, privacy probes, questions about administrators, and off-topic requests.
  - Removes false claims such as "help is on the way" or "I submitted your report".
- **Privacy:** it cannot see private report records. Conversations are deleted after 30 days (`AI_RETENTION_DAYS`), or immediately when the user deletes them.
- **Fallback:** without a provider, or when the provider fails or hits its quota, Kelela answers from verified content in the user's language.

### 4.5 Super Admin console

- Overview statistics and department performance.
- Report queue with filters.
- Case coordination:
  - review consent;
  - assign a department only if the survivor requested it;
  - write a need-to-know summary;
  - grant or revoke evidence access with a documented purpose;
  - reassign.
- Messages with the survivor (including "request more information") and with each department.
- Emergencies, with every location view audited.
- Administrator accounts: create, suspend, deactivate, view activity. Admin accounts are created only here, and the new admin receives an emailed link to set their own password.
- Audit log, privacy incidents (reviewed by people; nothing is penalised automatically), support directory, AI knowledge base, contact inbox.

### 4.6 Department consoles (Legal, Healthcare, Psychological)

- Only the admin's own assigned cases.
- Separate note tables for each department, and a status flow for each department.
- Evidence viewer only when access has been granted.
- A channel to the coordinator, and a way to raise a privacy concern.
- **Content review:** each department approves or edits the Kelela AI content in its area (legal texts, health and psychological articles, books and resources). An edit sends the item back for review.

### 4.7 Evidence viewer

- Encrypted on disk with AES-256-GCM.
- Viewed through **60-second, single-use tokens tied to the viewer**.
- Responses are `no-store` and show a watermark with the viewer and the time.
- No download control; the context menu and dragging are disabled.
- Every view is in the audit log.

> No web app can stop someone taking a screenshot or photographing a screen, and Kelela does not claim to. What it does guarantee is that every view can be traced to a person.

### 4.8 Authentication

- **Strong passwords required:** at least 12 characters, with an uppercase letter, a lowercase letter, a number and a special character, and no spaces. The server enforces this on registration, password reset, admin account setup and password change; the forms show a live checklist.
- Argon2id password hashing.
- A second step on every sign-in: an emailed 8-character code. The code is random, stored as an HMAC, expires after 10 minutes, works once, and allows at most 5 attempts.
- Account lockout after 5 failed passwords, plus rate limits.
- Sessions in httpOnly, `SameSite=Strict` cookies that can be revoked on the server. Logout revokes the session.
- Password reset and change. Registration does not reveal whether an email is already registered.
- Sign-in emails are deliberately neutral ("Your sign-in code"), in case someone else reads the inbox.

### 4.9 Languages

- Every UI string is in `client/src/i18n/locales/{en,am,om,ti}.json`. English is bundled; the other languages load when chosen.
- The Ethiopic font (Noto Sans Ethiopic) and Inter are self-hosted, so pages load no Google Fonts.
- The preferred language is saved to the user's profile.

> The Amharic, Afaan Oromoo and Tigrinya translations were drafted by AI and **must be reviewed by native speakers** before any pilot. See [§12](#12-project-status-what-is-done-and-what-is-not).

---

## 5. Getting started (local development)

**Requirements:** Node.js 20.6 or later (22 recommended) and PostgreSQL 14 or later (or a Neon database).

```bash
# 1. Backend
cd server
npm install
cp .env.example .env          # then fill in the values (see §6)
npx prisma migrate deploy     # creates all tables and the audit-log trigger
npm run db:seed               # FICTIONAL demo data and accounts, knowledge base in 4 languages,
                              # and legal texts and resources imported as PENDING_REVIEW
npm run dev                   # API on http://localhost:4000

# 2. Frontend (in a second terminal)
cd client
npm install
npm run dev                   # http://localhost:5173  (proxies /api to :4000)
```

**Demo accounts** (fictional; password `SafeHer-Demo-2026`, or the value of `SEED_DEMO_PASSWORD`):

| Role | Email |
|---|---|
| Super Admin | `wubgzer@kelela.demo` |
| Legal admin | `wubgzer.legal@kelela.demo` |
| Healthcare admin | `wubgzer.health@kelela.demo` |
| Psychological admin | `wubgzer.psych@kelela.demo` |
| Survivor | `survivor@safeher.demo` |

Without SMTP configured, the 8-character sign-in code is printed in the **server terminal**. This happens only in development.

### Useful scripts (`server/`)

| Command | What it does |
|---|---|
| `npm run dev` | Start the API with auto-reload. |
| `npm start` | Start the API (production). |
| `npm test` | Run the test suite against the test database (`.env.test`). |
| `npm run db:migrate` | Apply migrations (`prisma migrate deploy`). |
| `npm run db:migrate:dev` | Create a new migration after a schema change. |
| `npm run db:seed` | Load demo data, the knowledge base, and the legal-text import. |
| `npm run db:ingest` | Re-import legal texts and resources (as pending review). |
| `npm run db:reset` | **Delete everything** and re-run migrations. Development only. |
| `npm run ai:check` | Send one test request to Gemini and report whether it worked. Shows the key's length only, never the key. |

Client (`client/`): `npm run dev`, `npm run build`, `npm run preview`.

---

## 6. Configuration (`.env`)

All configuration lives in `server/.env`. Start from [`server/.env.example`](server/.env.example). **Never commit `.env`**; it is in `.gitignore`. The server checks the configuration at startup and refuses to start if a required value is missing.

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development` or `production`. |
| `PORT` | API port (default 4000). |
| `CLIENT_ORIGIN` | The web app's origin, used for CORS and the CSRF origin check. |
| `DATABASE_URL` / `DIRECT_DATABASE_URL` | PostgreSQL connection strings. On Neon, the first is the pooled one and the second the direct one. |
| `JWT_SECRET`, `EVIDENCE_TOKEN_SECRET`, `CODE_PEPPER` | Random secrets (see below). |
| `EVIDENCE_ENCRYPTION_KEY` | 32-byte key, base64, for AES-256-GCM evidence encryption. |
| `EVIDENCE_DIR` | Private folder for encrypted evidence. It must not be inside any public folder. |
| `MAX_EVIDENCE_FILE_MB`, `MAX_EVIDENCE_FILES` | Upload limits (defaults 15 MB and 6 files). |
| `SMTP_*`, `MAIL_FROM` | Email for sign-in codes and password reset. Required in production. |
| `AI_PROVIDER` | `gemini`, or `none` (Kelela answers only from verified content). |
| `GEMINI_API_KEY` | Google AI Studio key. **Backend only.** |
| `GEMINI_MODEL` | Default `gemini-3.5-flash`. |
| `AI_TIMEOUT_MS` | Provider timeout (default 30000). |
| `GEMINI_THINKING_LEVEL` | For Gemini 3 and later: `minimal`, `low`, `medium` or `high` (default `low`, for faster replies). |
| `SUPER_ADMIN_SKIP_CODE` | Default on: the Super Admin signs in with email and password only (team decision for the hackathon; every other role still needs the emailed code). Set `false` to require the code again. |
| `AI_RETENTION_DAYS` | Days before chatbot conversations are deleted automatically (default 30). |
| `CLIENT_DIST_DIR` | In production, the path to the built client (`../client/dist`). |

Generate the secrets:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # JWT_SECRET, EVIDENCE_TOKEN_SECRET, CODE_PEPPER
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"      # EVIDENCE_ENCRYPTION_KEY
```

---

## 7. Kelela AI and Gemini

1. Create a key in Google AI Studio.
2. Put it in `server/.env` as `GEMINI_API_KEY=...`. Do not paste it into chats, issues or frontend code.
3. Restart the API, then run `npm run ai:check` in `server/`. It prints the provider, the model, and whether one test request succeeded.

How a message is handled (all on the backend):

```
user message
  → safety check (emergency / self-harm, 4 languages)
  → remove emails and phone numbers
  → intent + guards (injection, privacy probes, off-topic, medicine/diagnosis)
  → retrieval: reviewed knowledge, approved legal articles, resources, directory entries
  → Gemini (system prompt + retrieved context + response language)
  → output validator (unlisted numbers, false dispatch claims, unsourced legal claims)
  → answer   (or a verified-content fallback if the provider fails)
```

The system prompt is in `server/src/services/ai/systemPrompt.js`. It is never sent to the browser.

**Free tier note:** Google's free tier allows only a few requests per minute and per day for each model. When the quota runs out, Kelela automatically uses its verified-content fallback. For a demo or pilot, enable billing on the Google AI Studio project.

---

## 8. Database

The schema is in [`server/prisma/schema.prisma`](server/prisma/schema.prisma), and the migrations are in `server/prisma/migrations/`. Main tables:

- **People and access:** users, survivor and administrator profiles, sessions, login challenges, password-reset tokens.
- **Cases:**
  - incidents, contacts, locations, consents, evidence;
  - case assignments, with separate legal, healthcare and psychological note tables;
  - status events.
- **Emergency:** emergency requests.
- **Communication:** conversations, messages, notifications, contact messages.
- **Accountability:** audit logs (a **database trigger rejects UPDATE and DELETE**), privacy incidents.
- **Knowledge:** support centers and services, knowledge articles, legal documents and articles, psychological resources, AI conversations and messages.

To change the schema, edit `schema.prisma`, run `npm run db:migrate:dev -- --name <change>`, and commit the generated SQL.

**Neon:**

1. Create a database named `safeher`.
2. Put the **pooled** connection string in `DATABASE_URL` and the **direct** one in `DIRECT_DATABASE_URL`. Both need `?sslmode=require`.
3. Run `npx prisma migrate deploy`.

---

## 9. Testing

### Automated backend tests

```bash
cd server
# needs a separate test database, configured in server/.env.test (test-only values, no real secrets)
DATABASE_URL=<test db> npx prisma migrate deploy
npm test
```

**Latest run: 114 tests, 114 passed, 0 failed.** The "audit_logs is append-only" lines in the output are expected; they come from the test that proves the trigger works. The tests use a fake AI provider, so they never call Gemini. They cover:

- **Authentication:**
  - registration and the two-step sign-in;
  - weak passwords rejected (missing uppercase, lowercase, number or special character, spaces, under 12 characters);
  - codes are random and single-use;
  - wrong password, and wrong or expired codes;
  - lockout;
  - the CSRF header;
  - logout revokes the session;
  - suspended admins are blocked;
  - password reset;
  - admins cannot create Super Admins.
- **Reporting:**
  - anonymous and linked reports;
  - online and physical forms;
  - encrypted evidence, and rejecting fake file types and oversized files;
  - location consent;
  - tracking and messages.
- **Authorization:**
  - a department can't read another department's notes;
  - an unassigned admin is blocked, even in the same department;
  - a survivor can't see another survivor's report;
  - evidence tokens are single-use and tied to the viewer, and revoking a grant works;
  - department admins can't reach Super Admin endpoints;
  - the audit log can't be changed.
- **Emergency:**
  - creation and location consent;
  - audited location views;
  - updates and cancellation;
  - one-tap SOS, with location and details attached later;
  - updates are rejected after the request is closed.
- **Kelela AI:** 27 acceptance tests from the Kelela brief, run against the real imported legal texts:
  - legal retrieval: unreviewed text withheld, missing articles never guessed, unsourced legal claims removed;
  - medicine and diagnosis guards;
  - center lookup with and without GPS;
  - four languages and switching mid-conversation;
  - privacy probes, prompt injection and off-topic questions;
  - per-department review permissions;
  - list tidying in the output validator.

### Browser testing

These flows were checked end to end in headless Chrome:

- the one-page report, with the consent saved in the database matching the choices;
- tracking with the right and wrong codes;
- the support-needs dropdown;
- the Support page city filter and empty state;
- the Contact form and its emergency tile;
- the one-tap SOS with location saved;
- page layouts at desktop and phone widths.

Gemini was tested live for emotional support, reporting help, emergency handling and legal questions with pending sources.

There are **no automated frontend tests** yet. The staff and admin consoles still need a full manual pass in a browser.

---

## 10. Production deployment

1. Build the client: `cd client && npm ci && npm run build`.
2. Configure the server:
   - `NODE_ENV=production`, every secret, and the database URLs;
   - SMTP and `GEMINI_API_KEY`;
   - `CLIENT_ORIGIN=https://your-domain`, `CLIENT_DIST_DIR=../client/dist`;
   - a persistent `EVIDENCE_DIR`.
3. Run `npx prisma migrate deploy`, then `npm start`. Express serves the web app and the API from **one origin**, with separate security headers (CSP) for pages and for the API.
4. Put it behind HTTPS (for example Render, Fly.io, or a VPS with Nginx or Caddy). Cookies get the `Secure` flag automatically in production, and `trust proxy` is set for one reverse proxy.
5. Before a real launch:
   - replace the demo directory entries with verified data and remove the demo accounts;
   - have native speakers review the translations;
   - have the One-Stop Center's clinicians and lawyers review the knowledge base;
   - confirm the emergency numbers.

---

## 11. Security and privacy

- **No secrets in the frontend.** API keys, database credentials and JWT secrets live only in `server/.env`. All AI calls go through the backend.
- **The backend decides access.** Roles come from the database session; the browser's idea of the user's role is never trusted.
- **CSRF protection:** a custom request header, an origin check, and `SameSite=Strict` cookies.
- **Security headers:** Helmet sets the CSP and other headers, and the app refuses to be framed by other sites. API responses are `no-store`.
- **Rate limits:** on sign-in, sign-in codes, reports, tracking, emergency, chat, the contact form and the whole API.
- **Input validation:** every request body is validated with zod. JSON bodies are limited to 100 KB.
- **Logging:** error messages don't reveal private information, and request bodies are never logged.
- **Audit trail:** sign-ins, failures, report and evidence access, assignments, status changes, messages, permission changes and denied attempts. The trail is append-only and enforced by the database.
- **Data minimisation:** notifications and emails carry no GBV details. Chat conversations expire. Contact details are removed before AI processing.
- **Honest limits:** Kelela does not promise absolute confidentiality and cannot prevent screenshots, and the interface says so.

To report a security problem, contact the maintainers privately rather than opening a public issue.

---

## 12. Project status: what is done and what is not

| Item | Status |
|---|---|
| Core platform (reporting, tracking, SOS, consoles, audit, evidence) | ✅ Built; covered by backend tests and browser checks. |
| Gemini (`gemini-3.5-flash`) | ✅ Connected and tested live. ⚠️ The free tier's quota is very small; enable billing for real use. |
| Translations (am, om, ti) | ⚠️ Drafted by AI. **Native-speaker review required.** This includes the emergency keywords in `server/src/services/ai/safety.js` and `intent.js`. |
| Health and psychological content | ⚠️ Marked **pending professional review** until a qualified department admin approves it. |
| Legal texts | ⚠️ Imported as **pending legal review**. |
| Support directory | ⚠️ Demo entries only. Real centers must be added and verified by an administrator. |
| Speech recognition for am, om and ti | Depends on the browser; many browsers support only English. Typing always works. Chrome's speech recognition sends audio to Google, and the interface says so. Kelela itself never stores chat audio. |
| Real-time updates | Polling every 15–20 s. No WebSockets, SMS or push notifications yet. |
| Evidence storage | Encrypted files on local disk. Production needs a persistent volume or a private object store; only `evidenceStorage.js` would change. The single-use token store and rate limiter keep their state in memory: fine for one server, use Redis for several. |
| Roles and permissions | A `Role` enum plus a central policy in code (`services/access.js`), not editable database tables. |
| Report retention and deletion | AI chats expire after 30 days. A retention policy for reports needs a legal and policy decision first. |
| Neon | Standard Postgres schema; developed and tested on local PostgreSQL 18, not yet run on Neon. |
| Frontend automated tests | Not yet written. |
| Home page photo | The hero shows the Kelela logo until a licensed photo is placed at `client/public/images/hero.jpg`. |

---

## 13. Project structure

```
.
├── client/                      React web app
│   ├── public/                  favicon, images/
│   └── src/
│       ├── api/                 fetch wrapper (cookies + CSRF header)
│       ├── components/          Layout, KelelaChat, EmergencyFlow, EvidencePicker,
│       │                        EvidenceViewer, CaseProgress, MessageThread, …
│       ├── context/  hooks/  lib/
│       ├── i18n/                I18nProvider + locales/{en,am,om,ti}.json
│       └── pages/               Home, Report, Chat, Support, Track, About, Contact,
│                                Privacy, Auth, Dashboard, admin/*, department/*
├── server/                      Express API
│   ├── prisma/                  schema.prisma, migrations/, seed.js, ingest.js, seed-data/
│   ├── scripts/check-ai.js
│   ├── src/
│   │   ├── app.js  index.js
│   │   ├── config/              env validation
│   │   ├── lib/  middleware/  routes/  services/
│   └── tests/                   node:test + supertest
└── docs/
    ├── API.md                   REST API reference
    └── KELELA.md                Kelela AI specification and content sources
```

---

## 14. API

All endpoints are under `/api`. Groups: `auth`, `reports`, `evidence`, `emergency`, `chat`, `support`, `messages`, `notifications`, `department`, `content`, `admin`. The full reference is in [docs/API.md](docs/API.md).

---

> **Naming.** The platform and its assistant are called **Kelela** and **Kelela AI**. Some internal identifiers keep the project's earlier name, `safeher`, so existing databases and sessions keep working: the `X-SafeHer-Request` header, the `sh_session` cookie, package and database names, and the demo account emails.

**Team NEXORITHM** · Her Safety. Her Voice. Her Future.
