# Kelela REST API

Base path: `/api`. All responses are JSON and sent with `Cache-Control: no-store`.

**Conventions**

- **Authentication.** The session is an httpOnly, `SameSite=Strict` cookie (`sh_session`): a JWT bound to a server-side session row that can be revoked. The user's role is always loaded from the database and is never trusted from the client.
- **CSRF.** Every `POST`, `PUT`, `PATCH` and `DELETE` must send the header `X-SafeHer-Request: 1`. If an `Origin` header is present, it must match `CLIENT_ORIGIN`.
- **Errors** look like `{ "error": "<code>", "message"?: string, "details"?: [{ path, message }] }`.
  - Validation failures return `400 validation_failed`.
  - Not being signed in returns `401 not_authenticated`.
  - The wrong role returns `403 insufficient_role`.
  - A record the caller may not access returns `404`, not `403`, so the response does not reveal that the case exists. The denied attempt is still recorded in the audit log.

**Legend:** 🌐 public · 🙋 survivor · 👑 Super Admin · 🏛 department admin (Legal, Healthcare or Psychological).

## Authentication — `/api/auth`

| Method | Path | Who | Description |
|---|---|---|---|
| POST | `/register` | 🌐 | Survivor registration: `{ email, password (10+ chars), displayName?, phone?, preferredLanguage, acceptPrivacy: true }`. It returns 201 even if the email already exists, so it cannot be used to check whether an account exists. |
| POST | `/login` | 🌐 | Step 1: `{ email, password }` returns `{ challengeId, expiresInMinutes }`. An 8-character code is emailed: generated with a CSPRNG, stored only as an HMAC, valid for 10 minutes, single-use, at most 5 attempts. After 5 wrong passwords the account is locked for 15 minutes. |
| POST | `/verify` | 🌐 | Step 2: `{ challengeId, code }` sets the session cookie and returns `{ user }`. |
| POST | `/logout` | any | Revokes the session. |
| GET | `/me` | any | Returns the current user. |
| PATCH | `/me` | any | `{ preferredLanguage?, displayName? }` |
| POST | `/password/forgot` | 🌐 | `{ email }` emails a reset link valid for 30 minutes. The response is the same whether or not the account exists. |
| POST | `/password/reset` | 🌐 | `{ token, password }` sets the new password and revokes all of the user's sessions. |
| POST | `/password/change` | any | `{ currentPassword, newPassword }` |

## Reports — `/api/reports`

| Method | Path | Who | Description |
|---|---|---|---|
| POST | `/` | 🌐/🙋 | Multipart request with a `data` field (JSON, see below) and up to 6 `evidence` files of at most 15 MB each. The file type is checked from the file's contents, not its name: JPEG, PNG, WebP, PDF, MP3, WAV, OGG, WebM and M4A are accepted. Returns `{ id, referenceNumber, trackingCode, evidenceCount }`. The tracking code is shown only once. |
| GET | `/mine` | 🙋 | The survivor's own reports, with progress for each department and a timeline. |
| GET | `/mine/:id` | 🙋 | One of the survivor's own reports. Any other ID returns 404. |
| POST | `/track` | 🌐 | `{ referenceNumber, trackingCode }` returns the report status, notifications, messages and emergency requests. |
| POST | `/track/messages` | 🌐 | `{ referenceNumber, trackingCode, body }`: an anonymous message to the coordinator. |

The `data` field contains:
`{ type: "ONLINE"|"PHYSICAL", category, platform (ONLINE), incidentDate "YYYY-MM-DD", incidentTime?, locationText?, description, preferredCenterId?, anonymous, linkToAccount, contact: { name?, method: none|in_app|phone|email, value?, safeToContact }, needs: { legal, healthcare, psychological, protection }, location?: { latitude, longitude, accuracy }, consent: { process: true, shareLegal, shareHealthcare, sharePsych, contact, location }, language }`.
A location is rejected unless `consent.location` is true.

## Emergency — `/api/emergency`

| Method | Path | Who | Description |
|---|---|---|---|
| POST | `/` | 🌐/🙋 | `{ assistanceType: safety\|medical\|legal\|psychological\|other, message?, contactMethod, contactValue?, shareLocation, location?, incidentId? }`. Returns `{ emergency, trackingCode }` and alerts every Super Admin. This **is not a dispatch service.** |
| POST | `/track` | 🌐 | `{ referenceNumber, trackingCode }` returns the request's status and the coordinator's update to the survivor. |
| POST | `/track/cancel` | 🌐 | The person who made the request cancels it. |
| GET | `/mine` | 🙋 | The survivor's own emergency requests. |

## Kelela AI — `/api/chat`

| Method | Path | Who | Description |
|---|---|---|---|
| POST | `/` | 🌐 | `{ message (≤2000), conversationToken?, language: en\|am\|om\|ti, location?: { latitude, longitude }, city? }`. `location` is optional, sent only after the user consents, used once to sort centers, and **never stored or logged**. |
| POST | `/history` | 🌐 | `{ conversationToken }` returns the messages in that conversation. |
| POST | `/delete` | 🌐 | `{ conversationToken }` deletes the conversation. |

Response fields from `POST /`:

- `reply`, `conversationToken`
- `language`: the detected language; `languageSwitched`: true if it differs from the selected one
- `intent`, `emergency`, `fallback`, `provider`
- `guard`: `prompt_injection`, `privacy`, `medication`, `off_topic` or `null`
- `credentialRemoved`
- `sources[]`: knowledge articles
- `legalSources[]`: `{ label, articleNumber, articleTitle, documentTitle, sourceUrl }`
- `legalPending[]`: requested article numbers that are not yet reviewed
- `resources[]`: book cards
- `centers[]`: `{ name, city, address, phone, hours, isVerified, isDemo, lastVerifiedAt, distanceKm, services[], directionsUrl }`
- `needsLocation`, `services[]`

Each message goes through these steps:

1. validation
2. removal of passwords and codes the user typed
3. language detection
4. emergency detection
5. **fixed guard replies** (no model call)
6. intent detection
7. retrieval of **approved** knowledge, legal articles, resources, centers and directory entries
8. LLM call with the backend-managed Kelela prompt
9. response checks: unverified numbers, dispatch claims, medicine names and doses, diagnoses, requests for passwords or codes

If the provider fails, the reply is built only from approved content. See [KELELA.md](KELELA.md).

## Support directory — `/api/support`

| Method | Path | Who | Description |
|---|---|---|---|
| GET | `/centers?lat&lng&city&category&q` | 🌐 | Support centers with their services. If `lat`/`lng` are given, results are sorted by distance; the coordinates are not stored or logged. |
| GET | `/services` | 🌐 | Active services. Each has `isVerified` and `isDemo` flags. |
| GET | `/cities` | 🌐 | Regions and cities that have centers. |
| GET | `/meta` | 🌐 | Incident categories. |
| POST | `/contact` | 🌐 | Contact form: `{ name?, email?, subject, body }`. |

## Notifications and messages

| Method | Path | Who | Description |
|---|---|---|---|
| GET | `/api/notifications` | any | Returns `{ unread, notifications[] }`. Each notification has a `type` and non-sensitive `params`; the client translates them. |
| POST | `/api/notifications/read-all`, `/api/notifications/:id/read` | any | Mark notifications as read. |
| GET/POST | `/api/messages/incident/:incidentId` | 🙋 (own report) / 👑 | Messages between the survivor and the coordinator. The admin may set `isInfoRequest`. |
| GET/POST | `/api/messages/assignment/:assignmentId` | 🏛 (own assignment) / 👑 | Messages between a department and the coordinator. |

## Evidence — `/api/evidence` (there is no download or export endpoint)

| Method | Path | Who | Description |
|---|---|---|---|
| GET | `/incident/:incidentId` | 👑 / 🏛 with a grant | Evidence metadata only. |
| POST | `/:id/view-token` | 👑 / 🏛 with a grant and survivor consent | Returns a token that is valid for 60 seconds, can be used once, and is tied to the requesting user and session. Each request is audited. |
| GET | `/view/:token` | the same user | Streams the decrypted file with `Content-Disposition: inline`, `no-store`, a sandboxed CSP and `nosniff`. Each view is audited. |

## Department consoles — `/api/department` (🏛)

Each department admin only ever sees assignments that belong to their own department **and** are assigned to them personally.

| Method | Path | Description |
|---|---|---|
| GET | `/stats` | Counts of the admin's own assignments by status. |
| GET | `/cases` | The admin's assigned cases, limited to what the department needs to know. Identity, contact details and GPS are never included. The full description is included only if the survivor consented to share it with this department. |
| GET | `/cases/:incidentId` | Case view, this department's notes only, status history, and `allowedStatuses`. |
| POST | `/assignments/:id/notes` | Adds a note, stored in this department's own table. |
| PATCH | `/assignments/:id/status` | Legal: ASSIGNED → UNDER_REVIEW → IN_PROGRESS → COMPLETED. Healthcare and Psychological: ASSIGNED → IN_PROGRESS → COMPLETED. |

## Content review — `/api/content` (🏛 by department; 👑 read-only)

Every write is audited, and any edit puts the item back to `PENDING_REVIEW`. Review body: `{ status: APPROVED|REJECTED|PENDING_REVIEW|ARCHIVED, note? }`.

| Method | Path | Who | Description |
|---|---|---|---|
| GET | `/legal/documents` | Legal admin, 👑 | Documents with article counts for each review status. |
| GET | `/legal/documents/:id` | Legal admin, 👑 | One document with its articles, in natural order. |
| PATCH | `/legal/documents/:id/review`, `/legal/articles/:id/review` | Legal admin | Approve, reject or archive. |
| PUT | `/legal/articles/:id` | Legal admin | `{ articleTitle?, originalText, simplifiedExplanation?, topics[] }` |
| GET/POST/PUT | `/resources[/:id]` | Psych admin (GET also 👑) | Books and guides. New and edited items are `PENDING_REVIEW`. |
| PATCH | `/resources/:id/review` | Psych admin | |
| GET/POST/PUT | `/knowledge[/:id]` | Department admin (GET also 👑) | Knowledge articles for the admin's own topic only (`healthcare`, `psychological` or `legal`). Another department's article returns 404. |
| PATCH | `/knowledge/:id/review` | Department admin | |

## Super Admin — `/api/admin` (👑, except where noted)

| Method | Path | Description |
|---|---|---|
| GET | `/stats` | Totals, cases per department, department performance and recent activity. |
| GET | `/cases?status&type&q&page` | Report queue. |
| GET | `/cases/:id` | Full coordination view: contact details, shared location, consent, evidence metadata, assignments and timeline. Every view is audited. Department notes are **not** included. |
| PATCH | `/cases/:id/status` | `{ status }` |
| GET | `/departments/:dept/admins` | Administrators who can be assigned to that department. |
| POST | `/cases/:id/assignments` | `{ department, assignedAdminId, sharedSummary, evidenceAccess, evidencePurpose }`. The department must be one the survivor requested. Evidence access needs her consent and a documented purpose. |
| PATCH | `/assignments/:id` | Reassign the case, edit the summary, or grant or revoke evidence access. |
| GET/POST | `/users` | List administrators, or create one (Legal, Healthcare or Psychological only). The new administrator receives a password-setup link by email. |
| PATCH | `/users/:id/status` | `{ status: ACTIVE\|SUSPENDED\|DEACTIVATED, reason }`. Suspending or deactivating revokes the administrator's sessions. |
| GET | `/audit?actorId&action&success&entityId&page` | Read-only audit log. The database rejects any UPDATE or DELETE on it. |
| POST | `/privacy-incidents` | Any admin (👑 or 🏛) can raise a privacy concern. |
| GET/PATCH | `/privacy-incidents[/:id]` | 👑 reviews concerns, which are handled by people (OPEN → INVESTIGATING → RESOLVED or DISMISSED). |
| GET | `/emergencies` | List emergency requests. |
| GET | `/emergencies/:id` | One request. Viewing a shared location is audited. |
| PATCH | `/emergencies/:id` | `{ status, assignedTeam, coordinatorNote (internal), survivorUpdate (visible to the survivor) }` |
| GET/POST/PUT | `/centers`, `/services` | Manage the support directory, including its verified and demo flags and `verificationNote`. |
| POST | `/centers/:id/verify` | `{ note? }` sets `isVerified` and `lastVerifiedAt` to now (audited). |
| GET/POST/PUT/DELETE | `/knowledge` | Knowledge base. Platform topics are approved here directly; `legal`, `healthcare` and `psychological` topics go to that department's review queue. |
| GET/POST | `/contact-messages`, `/contact-messages/:id/handled` | Contact-form inbox. |
