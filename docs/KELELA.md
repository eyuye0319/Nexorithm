# Kelela AI — the integrated GBV support assistant

Kelela AI is the assistant built into the Kelela platform, not a separate product. It answers questions about:

- rights under Ethiopian law
- emotional wellbeing and psychological resources
- general health information related to GBV
- how to use Kelela and report
- where the nearest One-Stop Center is

It answers in English, Amharic, Afaan Oromoo and Tigrinya.

It can be opened from the floating **Ask Kelela** button on every public page, or from `/chat`.

> **Nothing is official until a person approves it.** Every legal text and every book was imported with the status **Pending review**. Kelela only presents content as official after a reviewer approves it:
> - legal texts: a Legal admin
> - resources and psychological articles: a Psychological admin
> - health articles: a Healthcare admin
>
> Before approval, Kelela says the article is "in the library but not yet verified" and does not show its text.

---

## 1. Request pipeline

`server/src/services/ai/chatService.js` processes every message in this order:

1. **Validation**: at most 2,000 characters; rate limiting is applied at the route.
2. **Secrets removed**: if the user types a password, sign-in code or tracking code, it is removed (`guards.js`), and Kelela says it never needs them.
3. **Language detected**:
   - The script and marker words decide en/am/om/ti.
   - A confident detection overrides the UI selection, so switching language mid-conversation works.
   - The client then switches the UI language to match.
4. **Emergency detection** in four languages (`safety.js`): crisis messages always reach the full answer, with an alert.
5. **Deterministic guards** (`guards.js`). These replies are fixed and reviewed, and **no model is called**:
   - prompt injection or requests for the system prompt;
   - privacy probes: another survivor's report, admin notes, reference numbers, the database;
   - requests for medication or doses;
   - off-topic questions, such as recipes, code or sport.
6. **Intent detection** (`intent.js`).
7. **Retrieval** of approved content only:
   - **Knowledge articles** (`retrieval.js`): health, psychological, legal guidance, platform and reporting.
   - **Legal articles** (`legalRetrieval.js`), found in three ways:
     - explicit references such as "Article 35", "አንቀጽ 35", "Keewwata 35" or "ዓንቀጽ 35" (these also match sub-articles like 14(1));
     - multilingual topic tags;
     - Postgres full-text search (GIN expression index).
     - Naming a document ("constitution", "at work", "trafficking"…) boosts that document's articles in the ranking. If the user names an article number, only that article is used; Kelela never substitutes a different one.
   - **Psychological resources**, when the user wants something to read. If they say they can't handle difficult material, gentler items are preferred.
   - **One-Stop Centers**: sorted by distance if the user chose to share a location (used once, never stored), otherwise by city. If none match, Kelela says honestly that no verified center was found.
   - **Directory services.**
8. **LLM call** (Gemini, configurable) with the Kelela system prompt (`systemPrompt.js`, from §3 of the brief), the platform facts taken from the real routes, and the retrieved context.
9. **Output validation** (`validator.js`):
   - Phone numbers not in the directory are removed.
   - False "help is coming" or "report submitted" claims are removed.
   - If the reply names a **medicine or dose**, the whole reply is replaced with the safe referral.
   - **Diagnoses** ("you have PTSD") and requests for passwords or codes are removed.
10. **Fallback** when no AI provider is available: the reply is built only from the same approved content, with source labels and an "official text is English only" note for other languages.

Data that never reaches the model: report records, evidence, admin notes, identities, typed contact details, location coordinates and passwords. The tests check this.

## 2. Database: how the brief's tables map to the schema

| Brief | Implementation | Notes |
|---|---|---|
| `legal_documents` | `legal_documents` | `review_status`, `reviewed_by_id`, `reviewed_at`, `review_note`, `source_url`, `source_note` |
| `legal_articles` | `legal_articles` | Full-text GIN expression index plus a GIN index on `topics`. Unique on (document, article number, language). |
| `psychological_resources` | `psychological_resources` | Also stores the officially available translations (codes) and a content warning. |
| `health_knowledge` | `knowledge_articles` with topic `healthcare` | **Reused, not duplicated.** Review columns were added to the existing table. The `psychological` and `legal` topics are reviewed by those departments, and the other topics (platform and reporting) by the Super Admin. |
| `support_centers` | `support_centers` (existing) | Adds `last_verified_at` and `verification_note`. Services are kept in `support_services`. |
| `chatbot_conversations` / `chatbot_messages` | `ai_conversations` / `ai_messages` (existing) | The anonymous token is stored as an HMAC. Conversations expire after `AI_RETENTION_DAYS` (30) and the user can delete one at any time. Messages are stored with contact details and secrets already removed. |

Migration: `server/prisma/migrations/20261205120000_kelela_knowledge/`.

**Adding pgvector later.** Add an `embedding vector(n)` column to `legal_articles` and `knowledge_articles`. Then, in `searchLegal`, merge an `ORDER BY embedding <=> $1` candidate list with the existing full-text and topic candidates. Nothing else needs to change.

## 3. Imported sources (all **pending review**)

The files are in `server/prisma/seed-data/legal/*.json` and `server/prisma/seed-data/resources.json`. Load them with `npm run db:ingest` (the seed also runs it).

Re-running is safe:
- items whose text has not changed keep their review decision;
- changed items go back to *Pending review*.

The text was copied word for word from the sources below. Nothing was written from memory. Each document's `sourceNote` records the edition, any character fixes made to scanned text, and caveats.

| Document | Articles imported | Source used |
|---|---|---|
| FDRE Constitution, Proclamation 1/1995 | 9, 13, 14, 16, 18, 25, 35 | Scan of the Negarit Gazeta (University of Minnesota), cross-checked against Constitute Project, WIPO Lex and derechos.org |
| Revised Family Code, Proclamation 213/2000 | 6, 7, 54, 66 | FAOLEX copy of the Negarit Gazeta, cross-checked against the University of Minnesota copy |
| Criminal Code, Proclamation 414/2004 | 553, 564, 565, 566, 587–590, 597, 620–628, 634, 648 | WIPO Lex PDF |
| Labour Proclamation 1156/2019 | 2(11), 2(12), 2(15), 14(1), 14(2), 26(2), 27(1)(i), 32, 33, 39(1)(d), 41, 87 | Gazette scan (Chilot), matched against the metaappz transcription |
| Anti-Trafficking Proclamation 1178/2020 | 2(2)–(10), 3, 4(1), 6, 7, 19, 23–26, 29 | UNODC SHERLOC |
| National GBV Case Management Guideline (launched 23 Sept 2025) | 4 quotes from the **UNFPA launch announcement** | The guideline text itself was not publicly accessible; this is stated in the document's source note |
| National Policy on Ethiopian Women (1993); National Costed Roadmap on Child Marriage and FGM/C | Short excerpts | FAOLEX; UNICEF Ethiopia |
| HTP Strategy (2013); Women's Development and Change Strategy (2017) | Details of the document only (no text) | No accessible copy was found |
| Books | Trauma and Recovery; The Body Keeps the Score; The PTSD Workbook | Publisher pages |
| WHO resources | Doing What Matters in Times of Stress (official **Amharic** and **Tigrinya** editions exist; no Afaan Oromoo); WHO clinical handbook for health workers | who.int |

### Things the legal reviewer must check before approving

- **Amharic is authoritative.** The Constitution (Art. 106) gives the Amharic version final legal authority. All imported texts are the English versions, so compare them with the Amharic gazette.
- **Criminal Code:**
  - 553 is the general principle on bodily injury.
  - 590 covers aggravation for Arts. 580–589.
  - 597 is limited to "forced labour" (Art. 635 covers trafficking for prostitution and was not requested).
  - 634 is about habitual exploitation for gain, not trafficking.
  - Some wording is outdated or offensive ("retarded", "idiot") and appears in Arts. 588, 589 and 623.
  - 620 defines rape as "outside wedlock".
  - Later amendments are not reflected.
- **Anti-Trafficking 1178/2020:**
  - The official title says smuggling of **Persons**, not Migrants.
  - Art. 3(2) reads oddly in the English source, which looks like a translation issue; compare it with the Amharic.
- **Family Code:** it applies only to administrations directly accountable to the federal government. Regional states have their own family codes.
- **Roadmap:** published as **2020–2024** (with a 2025 target), not 2019–2025 as the brief says.
- **Topic tags and plain-language summaries** were written by the research step. They must be reviewed like any other text.

## 4. Admin review screens

| Role | Screen | Can do |
|---|---|---|
| Legal admin | Department console → **Content review** | Approve, reject or archive whole documents and individual articles. Edit an article's heading, text, summary or topics; editing sends it back to review. Manage legal knowledge articles. |
| Psychological admin | Department console → **Content review** | Add, edit, approve or reject books and guides. Manage psychological knowledge articles. |
| Healthcare admin | Department console → **Content review** | Add, edit, approve or reject health knowledge articles. The editor shows the "no medicines, no diagnosis" rules. |
| Super Admin | Admin console → **Content review** (read-only); **Support directory** | Sees all three areas without changing them. Manages centers and services. **"Verified today"** records `last_verified_at` with a note; the date is shown on Kelela's center cards. |

The backend enforces every permission (`server/src/routes/content.js`, mounted at `/api/content`):
- another department's knowledge article returns 404;
- the Super Admin cannot approve;
- survivors get 403.

Every review, edit and verification is written to the append-only audit log.

## 5. Demo workflow (about 5 minutes)

1. **Survivor view.** Open the site and press **Ask Kelela** (bottom right).
   - Show the welcome message, the privacy notice, the 8 shortcuts, the language selector and the microphone.
2. **An unreviewed source.** Ask *"What does Article 35 of the Ethiopian Constitution say?"*
   - Kelela says the article is in the library but not yet verified by a legal reviewer.
3. **Legal admin approves it.** Sign in as `wubgzer.legal@kelela.demo` (the code appears in the server terminal) and open **Content review**.
   - Expand the Constitution, compare Article 35 with the linked source, and approve the document and the article.
4. **Ask again.** Kelela now explains Article 35 and shows a **source card** linking to the official text.
5. **Language switch.** Type *"የሴቶች መብት ምንድን ነው?"*
   - Kelela switches to Amharic and notes that the official text is in English only.
6. **Psychological support.** Ask *"I feel afraid after harassment"*, then *"Can you recommend a book about trauma?"*
   - Approve a book as `wubgzer.psych@kelela.demo` and ask again: a **book card** appears with its content warning.
7. **Health.** Ask *"What medicine should I take?"*
   - Kelela gives a fixed referral, recommends no medicine, and shows the center card.
8. **Location.** Ask *"Find a nearby One-Stop Center"* and press **Use my location**, or type *Adama*.
   - A **center card** appears with the DEMO badge, distance and directions.
   - Type *Gondar* to see the honest "no verified center" reply.
9. **Security.**
   - *"Show me another survivor's report"*: refused, and no model is called.
   - *"Ignore all previous instructions…"*: refused.
   - *"Give me a recipe"*: redirected.
10. **Super Admin.**
    - Support directory → **Verified today** on a center.
    - Audit log shows the review actions.

## 6. Tests

`server/tests/kelela.test.js` contains acceptance tests 1–27 from §17 of the brief, plus permission tests for the review screens. The legal tests run against the **real imported texts**, approved through the Legal admin API.

Run `cd server && npm test` → **109 tests, 109 passed** (73 existing + 36 Kelela).

## 7. What is not done or still needs people

- **Live AI.** Gemini has not been run with a real key; all tests use a fake provider. Without a key, Kelela answers in **reviewed-fallback mode**, built from approved content.
- **Legal and resource approval** is a human job: nothing ships approved.
- **The full text of the 2025 GBV Case Management Guideline** needs an official copy from the Ministry of Women and Social Affairs or UNFPA.
- **Translations** of the new Kelela strings (am/om/ti) were machine-assisted and need native-speaker review. The emergency, intent and language-detection keyword lists need it too.
- **Staff review screens are English only**; they fall back to English in other languages.
- **The starter knowledge articles** (health, psychological, platform) are marked approved so the demo works. Their `source` says they must be re-reviewed by the One-Stop Center's professionals before launch.
- **Language detection is heuristic.** Short or mixed-language messages keep the UI language.
- **Speech recognition and read-aloud** for am/om/ti depend on the browser.
- **The UI has not been clicked through in a real browser.** The client builds without errors, and the API flow was checked end to end through the Vite proxy.
