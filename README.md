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
| `npm run db:generate` | New migration after changing `dashboard/db/schema.ts` |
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

## iPhone Shortcuts

Bank SMS and "Log cash expense" are set up once on the iPhone: see [docs/shortcuts.md](docs/shortcuts.md).

## Rules kept from the handoff

- Money is integer minor units plus a currency. Money in "+" in nile, money out "−" (U+2212) in ink, transfers muted.
- Budgets at 80% or more turn coral. Calendars start on Sunday; Friday and Saturday are off.
- Safe to spend today = (month's spending money − variable spending before today) ÷ days left including today.
