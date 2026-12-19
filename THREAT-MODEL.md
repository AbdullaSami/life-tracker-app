# Threat model: life-tracker-app
<!-- threat-model-format: 1 -->

DRAFT written by an agent from the code. Statements marked `(assumed)` are not in the repository: the owner must correct them.

## System
A single-owner personal app: money (accounts, transactions, bank SMS parsing), projects with milestones and payments, tasks, learning, subscriptions, reminders and a contact-form inbox.
`dashboard/` is a Next.js 16 app on Vercel (Clerk sign-in, Postgres on Neon, Vercel Blob, web push) with the API under `/api/v1`. `tracker-app/` is an Expo iOS app that is also exported as a web app served at `/app`. `packages/` hold shared code: `domain` (Zod schemas), `api-client`, `sms-parser`, `ui`.
One owner operates it. Sign-up is off in Clerk and `OWNER_USER_ID` restricts the user (assumed: it is set in production).
A GitHub Actions workflow calls the reminders cron endpoint with `CRON_SECRET`. Does not ship: `life-app-ui/` (design mock-ups), `docs/`, `scripts/` (build helpers), tests.

## Principals
- P1 Owner: the one signed-in Clerk user (web session cookie or Bearer token from the iOS app). Controls: every API field and upload. Trusted for: everything in the app.
- P2 API key holder: a script or iPhone Shortcut with an `X-Api-Key: lk_...` key and a scope (`ingest:sms`, `tasks:write`, `read`, others). Controls: the body of the routes its scope allows. Trusted for: only the actions of its scopes.
- P3 Cron caller: holds `CRON_SECRET`. Controls: nothing but the trigger. Trusted for: running the scheduled jobs.
- P4 Anonymous internet user: no credentials. Controls: the contact form body and Origin header, the `/p/<token>` URLs, any URL of the site. Trusted for: nothing.
- P5 Client with a share link: anyone who holds a project's `/p/<token>` link. Controls: the token. Trusted for: reading that one project's client view and invoice.
- P6 Content authors: senders of the SMS texts and of contact-form messages, and the owner of a Clerk-unrelated site in the contact-site list. Controls: text that the app stores and later shows to the owner. Trusted for: nothing.

## Assets
- A1 Financial data: balances, transactions, bank account numbers (encrypted with `ENCRYPTION_KEY`), rules, exchange rates.
- A2 Credentials and secrets: Clerk session, API keys (stored as SHA-256 hashes), `CRON_SECRET`, `ENCRYPTION_KEY`, `TURNSTILE_SECRET_KEY`, VAPID keys, Blob token, database URL.
- A3 Business data: projects, budgets, income, milestones, payments, client names, invoice details.
- A4 The owner's contact inbox (private messages of real people) and push-notification tokens.
- A5 Integrity of balances: a forged or replayed SMS or API call can change what the owner believes they have.

## Wanted
- W1 Any way for P4 or P5 to read, change or create data without the owner's credentials. Where: S1, S2, S3, S4. Why: a single-owner app has no tenant boundary but this one.
- W2 A key or scope that does more than its name says (an `ingest:sms` or `tasks:write` key reaching other routes or other data). Where: S1, S5. Why: keys are long-lived and sit in Shortcuts and agents.
- W3 A client link or invoice that shows more than tasks by column, done milestones, payments and the invoice (notes, phone numbers, budget, income, expenses, account names), or a token that can be guessed or kept after rotation or switching off. Where: S3. Why: it is the one page meant for outsiders.
- W4 Stored or reflected script injection from SMS text, contact messages, project, task, course or merchant names into the dashboard, the app web build, or the public pages. Where: S2, S3, S4, S6. Why: P6 text is rendered to the owner who holds full access.
- W5 Server-side request forgery, path traversal or unsafe file handling in logo upload, Blob use, exports and the logo or favicon fetches. Where: S6. Why: uploads and fetches run on the server.
- W6 SQL injection, mass assignment, or a Zod schema that lets a caller write a field it should not (for example `shareToken`, `source`, ids). Where: S1, S5. Why: every route passes a body to the database layer.
- W7 Flaws in secret handling: a secret in logs, responses, the web bundle or the repository; weak comparison; missing or wrong rotation and revocation of API keys and share tokens. Where: S1, S5, S7. Why: A2.
- W8 Replay, duplication or forgery of bank SMS ingest that changes balances (including the withdrawal action that re-anchors a balance). Where: S2. Why: A5.
- W9 Abuse of the contact form that gets past Turnstile, the honeypot, the rate limit or the CORS site list. Where: S4. Why: it is the only anonymous write.

## Not wanted
(empty: no owner statement yet. Ask the owner which kinds of report they would close.)

## Validation
- V1 A finding names the principal (P1 to P6), the input it controls, the control that is missing or wrong, with file and line, and the data or action gained.
- V2 Local checks use the unit tests with the in-process Postgres (`cd dashboard && npx vitest run`) and dummy data only. Never probe the deployed site, Clerk, Neon, Vercel or the GitHub repository settings.
- V3 A fact that only the deployed settings can decide (Clerk sign-up off, `OWNER_USER_ID` set, Vercel environment values, Turnstile keys, deployment protection) is `needs_validation` with the exact setting to check, not a finding.

## Surfaces
### S1 Authenticated API
- paths: `dashboard/lib/api.ts`, `dashboard/lib/auth.ts`, `dashboard/proxy.ts`, `dashboard/app/api/v1/**/route.ts`, `dashboard/lib/api-keys.ts`
- reached by: P1, P2, P3
- input: JSON bodies, query strings, path ids, `X-Api-Key`, Bearer and cookie sessions, multipart uploads.
- controls: `route()` authenticates with Clerk (`userCaller`, optional `OWNER_USER_ID`), or an API key looked up by SHA-256 hash and checked against the scope, or the cron secret compared with `safeEqual`; Zod schemas from `packages/domain` validate bodies and queries. `proxy.ts` protects pages with Clerk and leaves `/api`, `/sign-in`, `/p` and `/app` to their own checks.
- sinks: Drizzle queries in `dashboard/lib/**`, Blob storage, web push, outgoing HTTP.
- invariants: I1 no route handler runs without `route()` (enforced in `dashboard/lib/api.ts`); I2 a key reaches only routes that list one of its scopes; I3 `DEV_SKIP_AUTH` works only when `NODE_ENV` is `development` (`dashboard/lib/auth.ts`).

### S2 Bank SMS ingest and parser
- paths: `dashboard/app/api/v1/ingest/sms/route.ts`, `dashboard/lib/sms/**`, `packages/sms-parser/**`, `dashboard/app/api/v1/parser-rules/**`
- reached by: P2 (scope `ingest:sms`), P1 (rules); the text itself comes from P6
- input: `sender`, `body`, `receivedAt` and user-written regex rules.
- controls: scope check in `route()`; duplicate detection; rules run against the body; the withdrawal action moves money to Cash and anchors the bank balance to the figure in the text.
- sinks: transactions, balances (`anchorBalance`), regex execution (user rules), review inbox.
- invariants: I4 a duplicate SMS creates one transaction; I5 a rule cannot run unbounded time on a hostile body (not verified: check for catastrophic backtracking).

### S3 Client share link and invoice (public)
- paths: `dashboard/app/p/**`, `dashboard/lib/share.ts`, `dashboard/app/api/v1/projects/[id]/share/route.ts`
- reached by: P5, P4 (guessing tokens)
- input: the `token` path segment.
- controls: an 18-byte random token (`randomBytes`, base64url), unique column; `sharedView()` selects only task titles and milestone names, payment titles, amounts and dates, the owner's invoice name and payment details; replacing or removing the token stops the old link.
- sinks: server-rendered React pages; the owner's invoice details are printed.
- invariants: I6 `sharedView` returns no notes, phone numbers, budget, income, expenses or accounts (enforced in `dashboard/lib/share.ts`); I7 an unknown, short or removed token gives 404.

### S4 Public contact form
- paths: `dashboard/app/api/v1/public/contact/route.ts`, `dashboard/lib/messages.ts`, `dashboard/lib/turnstile.ts`, `dashboard/lib/rate-limit.ts`, `dashboard/app/api/v1/contact-sites/**`
- reached by: P4, P6
- input: name, email, message and other fields, the Origin header, `x-forwarded-for`, a Turnstile token, a honeypot field.
- controls: CORS only for sites in the owner's list; Turnstile verification; rate limit of 5 per hour per address; honeypot and link count for spam.
- sinks: `contact_messages` table, push notification, the messages page.
- invariants: I8 a message is stored only for a listed Origin and a valid Turnstile token; I9 the rate limit key cannot be chosen freely by the caller beyond what the platform proxy allows (assumed: Vercel sets `x-forwarded-for`).

### S5 Secrets, API keys and settings
- paths: `dashboard/lib/api-keys.ts`, `dashboard/lib/crypto.ts`, `dashboard/lib/env.ts`, `dashboard/app/api/v1/api-keys/**`, `dashboard/app/api/v1/settings/**`, `dashboard/app/api/v1/agent/**`, `dashboard/lib/agent.ts`
- reached by: P1, P2
- input: key names and scopes, settings fields, agent task payloads (titles, phone numbers).
- controls: keys are shown once and stored as SHA-256; revocation via `revokedAt`; AES-256-GCM for account numbers.
- invariants: I10 a created key never returns its secret again; I11 `agent/tasks` with `tasks:write` creates tasks only.

### S6 Content, uploads and exports
- paths: `dashboard/lib/logos.ts`, `dashboard/lib/banks.ts`, `dashboard/lib/subscriptions.ts`, `dashboard/app/api/v1/banks/[id]/logo/route.ts`, `dashboard/app/api/v1/subscriptions/[id]/logo/route.ts`, `dashboard/app/api/v1/export/route.ts`, `dashboard/app/api/v1/transactions/export/route.ts`, `dashboard/lib/export.ts`
- reached by: P1; the data inside comes from P6
- input: image uploads (PNG, SVG, JPEG, WebP up to 512 KB), exported rows.
- controls: type and size checks in `logoFromForm`; CSV export of stored text.
- invariants: I12 an uploaded SVG cannot run script where it is served; I13 CSV cells that start with `=`, `+`, `-` or `@` are neutralised (not verified).

### S7 Scheduled jobs and push
- paths: `dashboard/app/api/v1/cron/**`, `dashboard/lib/push.ts`, `dashboard/lib/reminders.ts`, `dashboard/app/api/v1/push-tokens/**`, `.github/workflows/reminders.yml`
- reached by: P3, P1
- input: the bearer secret; push tokens from devices.
- controls: `isCron` with `safeEqual`; the workflow keeps the secret in GitHub Actions secrets.
- invariants: I14 cron routes refuse a missing or wrong secret (also when `CRON_SECRET` is empty).

### S8 Client apps
- paths: `tracker-app/src/**`, `tracker-app/scripts/build-web.mjs`
- reached by: P1; P6 text is shown inside it
- input: API responses, deep links, stored session.
- controls: Clerk token in secure storage; the web build is served at `/app` without a Clerk gate (the API checks each request).
- invariants: I15 the bundle holds only public values (Clerk publishable key, API URL), no secret.

### S9 Database schema and migrations
- paths: `dashboard/db/**`
- reached by: deployment only
- controls: Drizzle migrations; seed data.
- invariants: I16 `db/seed.ts` creates no default credentials or keys.
