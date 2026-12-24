# Life app


One npm workspace with two apps and three shared packages.

```
dashboard/            Next.js 16 web dashboard + REST API (/api/v1), deployed to Vercel
tracker-app/          Expo (SDK 58) iOS app
packages/domain       Zod API schemas, money and date helpers, safe-to-spend calculation (+ tests)
packages/ui           Design tokens, single source for web and iOS (from life-app-ui)
packages/api-client   Typed /api/v1 client used by the iOS app
packages/sms-parser   Bank SMS rules and best-guess parsing (server and the browser rule tester)
life-app-ui/          The design handoff (HTML). Visual spec for every screen.
```

## First-time setup

1. `npm install` at the repo root (installs everything; do not install inside the apps).
2. Create a **Neon** database and a **Clerk** application (turn sign-up off; turn on Apple and passkeys).
3. `cp dashboard/.env.example dashboard/.env.local` and fill it in.
   Generate the encryption key with `openssl rand -base64 32` and keep a copy somewhere safe.
4. `npm run db:migrate` then `npm run db:seed`.
5. `cp tracker-app/.env.example tracker-app/.env.local` and fill it in.

## Try it locally without Neon or Clerk

```sh
cd dashboard
printf "DATABASE_URL=pglite:./.data/db\nDEV_SKIP_AUTH=1\nENCRYPTION_KEY=$(openssl rand -base64 32)\n" > .env.local
npm run db:seed && npm run db:sample   # categories, jobs, banks, Cash + a sample month
npm run dev
```

The root layout still loads Clerk, so also add a publishable key (any well-formed one works while `DEV_SKIP_AUTH=1`):
`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_$(printf 'example.clerk.accounts.dev$' | base64)`.

`pglite:` is Postgres running in WebAssembly, stored in `dashboard/.data`. `DEV_SKIP_AUTH=1` skips sign-in in
development only; production builds ignore it. Add real Clerk keys when you want sign-in.

## Everyday commands (from the root)

| Command | What it does |
| --- | --- |
| `npm run dev:web` | Dashboard on http://localhost:3000 |
| `npm run dev:ios` | iOS app (needs a development build because of native modules: `npx expo run:ios` in tracker-app) |
| `npm run typecheck` | Typecheck every package |
| `npm test` | Unit tests (domain) and database tests (dashboard, on in-memory PGlite) |
| `npm run tokens` | Regenerate `dashboard/app/styles/tokens.css` after changing `packages/ui/src/tokens.ts` |
| `npm run db:generate` | New migration after changing `dashboard/db/schema.ts`. Production builds on Vercel apply it before going live (`dashboard/scripts/migrate-on-deploy.mjs`); previews never migrate |
| `npm run apikey -w dashboard -- "iPhone Shortcuts" ingest:sms,transactions:write` | Create an API key for the Shortcuts (printed once) |

In development, http://localhost:3000/design-system shows every web component with the handoff's sample data
(no sign-in needed in development only). On iOS: More > Design system (development builds only).

## Subscriptions and bills

- A bank SMS transaction marks an item paid when its merchant contains the item's "Merchant in the bank SMS" text
  (whole words: "WE" matches "WE INTERNET", not "SWEETS") and the amount is within ±10%. It can arrive up to 10 days
  before the due date. Bills set to "amount varies" match any amount, and that amount becomes the next estimate.
- A matched or recorded payment moves the item to its next due date and stops counting as day-to-day spending
  (the bill is already set aside as a fixed bill in safe to spend). A different charge flags a price change.
- `dashboard/vercel.json` runs `GET /api/v1/cron/daily` at 05:00 UTC with `CRON_SECRET`: push reminders 3 days before
  each due date and before a free trial ends, sent once each. Pushes go through Expo to the devices the iOS app
  registered; turn the module off in Settings > Notifications.

## Portfolio contact form

- Add each site in Settings > Contact form sites (for example `yourdomain.dev`; subdomains count too). Only those
  origins may post, and the browser gets CORS headers for them alone.
- The form posts JSON to `POST /api/v1/public/contact`:
  `{ name, email, message, company?, projectType?, budget?, page?, turnstileToken, website? }`.
  `turnstileToken` comes from the Cloudflare Turnstile widget (set `TURNSTILE_SECRET_KEY`; the test secret
  `1x0000000000000000000000000000000AA` always passes). Keep `website` as a hidden, empty field: bots that fill it,
  and messages with more than 3 links, are kept as spam. Each address may send 5 messages an hour.
- A new message sends the push "New message from Sara via Portfolio"; tapping it opens the message on the iPhone.
  "Turn into a project" adds a freelance project and a first task "Reply to Sara" due today.

## Tasks, learning, work days and reminders

- **Tasks:** the dashboard board moves a task between To do, Doing and Done when you drag its card (or open it and
  change the status). The iPhone Tasks tab shows Today (with overdue), Upcoming and Projects. A task with no time is
  due "on that day" (stored as local midnight).
- **Learning:** add phases, then courses in them, on the Learning page or in the app; edit or delete any phase,
  course or study session. Nothing is seeded. Logging time on a course that has not started moves it to in progress.
  The weekly goal is 6 hours (`settings.study_goal_minutes_per_week`).
- **Work days:** days on a job's weekly schedule count as worked unless you mark them off, leave or holiday;
  freelance days count only when marked, with a note saying what they were for.
- **Reminders:** `GET /api/v1/cron/reminders` (with `Authorization: Bearer CRON_SECRET`) pushes each due
  reminder. One-time reminders are then done; repeating ones move to their next time, and missed ones are skipped
  instead of sent in a burst. Vercel's Hobby plan allows cron jobs once a day at most, so `dashboard/vercel.json`
  only runs the daily job: call the reminders URL every 15 minutes from an outside scheduler (for example
  cron-job.org, with that header). On Pro, add `{ "path": "/api/v1/cron/reminders", "schedule": "*/15 * * * *" }`
  to `vercel.json` instead. Bill and trial reminders come from Subscriptions and bills on their own.

## Settings, notifications and export

- **API keys:** create one per Shortcut in Settings (web, or iPhone → More → Settings → Shortcuts). Each key can do
  one thing: `ingest:sms` (Bank SMS), `transactions:write` (Log cash expense) or `read`. The key is shown once;
  only a hash is stored. Revoking a key stops it at once and keeps the row for the record.
- **Notifications:** one switch per module. Pushes sent: a bank message needs review, a budget (or the month's
  spending money) reaches 80% or 100%, bills and trials, new portfolio messages, your reminders, and a morning
  learning nudge while the week is under your study goal (0 hours turns it off).
- **Exchange rates:** the daily cron (`/api/v1/cron/daily`) fetches rates to EGP from open.er-api.com. A rate you
  set by hand in Settings is kept for that day instead of being overwritten. Transactions use the rate of their day.
  The base currency is EGP and stays EGP: every stored base amount is in EGP.
- **Export:** Settings → Export all data downloads one JSON file (`GET /api/v1/export`, also allowed for a `read`
  key). It holds everything except key hashes, push tokens, encrypted account numbers and contact-form IP hashes.
- **Account statement (كشف حساب):** Money → Statement in the dashboard, or Money → Accounts → Statement in the app.
  One account or all, between two days, as PDF or Excel: opening balance, every transaction with its running
  balance, closing balance; a transfer shows on both accounts. `GET /api/v1/statements?accountId=&from=&to=&format=pdf|xlsx`
  (signed in or a `read` key). The app asks `POST /api/v1/statements/link` for a link that works for 10 minutes
  without signing in (HMAC from `ENCRYPTION_KEY`) and opens it in the browser to share or save.
- **Backups:** Neon keeps point-in-time history for your branch (the free plan keeps a short window; check the
  project's "History retention"). To go back, create a branch from a past time in the Neon console and point
  `DATABASE_URL` at it, or restore the main branch from it. The JSON export is a second copy you keep yourself.

## The app on your iPhone (web app, no Apple account)

The iPhone app also builds for the web (`tracker-app/scripts/build-web.mjs`, run by the dashboard's `npm run build`)
and the dashboard serves it at `/app`. Phones that open the dashboard's address are sent there.

1. On the iPhone, open `https://<your-dashboard>/app` in Safari, tap Share, then **Add to Home Screen**.
2. Open **Life** from its icon and sign in with the code sent to your email (once).
3. More → Settings → This iPhone: tap **Turn on** for notifications, and switch on **Face ID lock**.

- Notifications are Web Push (iOS 16.4+, only from the Home Screen icon). The server needs `VAPID_PUBLIC_KEY` and
  `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`); every alert also goes to the native app if installed.
- The Face ID lock is a key on this iPhone (WebAuthn): it asks for Face ID when you open Life and when you come back.
- Nothing expires: it is a website, so no Apple Developer account and no 7-day limit.
- To try it locally: `EXPO_PUBLIC_DEV_SKIP_AUTH=1` with the dashboard on `DEV_SKIP_AUTH=1`, then
  `npx expo export -p web --output-dir ../dashboard/public/app` in tracker-app and open http://localhost:3000/app.

## Install the iPhone app on your own iPhone (free Apple ID)

No Apple Developer Program needed. Once:

1. Install Xcode from the Mac App Store and open it once. In Xcode → Settings → Accounts, add your Apple ID
   (this makes a free "Personal Team").
2. `brew install cocoapods`
3. Plug in the iPhone, trust the Mac, and turn on Developer Mode (Settings → Privacy & Security).

Then, from `tracker-app`: `npm run ios:personal` (pick your iPhone when asked). It builds a Release copy with the
bundle id `dev.abdullasami.life` (change with `PERSONAL_BUNDLE_ID`). The first time, allow it on the iPhone in
Settings → General → VPN & Device Management.

- Free-account installs stop opening after 7 days: plug in and run `npm run ios:personal` again. Data lives on
  the dashboard, so nothing is lost.
- Apple gives free accounts no push notifications, so this copy does not get them.
- Sign in once with a code sent to your email; after that Face ID (or the passcode) unlocks the app at launch
  and whenever you come back to it. In Clerk, keep "Email verification code" on and sign-up off.

## Projects and the planning agent

Projects have a budget and an income, milestones, and payments (collections) that land in the account you choose,
or that you mark from an incoming bank message ("Project payment" on the transaction). Daily tasks are kept apart
from project tasks. An agent can plan your days through the API: see [docs/agent-api.md](docs/agent-api.md). Claude can also connect as an MCP connector: see [docs/mcp-connector.md](docs/mcp-connector.md).

## iPhone Shortcuts

Bank SMS and "Log cash expense" are set up once on the iPhone: see [docs/shortcuts.md](docs/shortcuts.md).

## Rules kept from the handoff

- Money is integer minor units plus a currency. Money in "+" in nile, money out "−" (U+2212) in ink, transfers muted.
- Budgets at 80% or more turn coral. Calendars start on Sunday; Friday and Saturday are off.
- Safe to spend today = (month's spending money − variable spending before today) ÷ days left including today.
