# Web Dashboard and API: Implementation

Next.js (App Router) on Vercel, TypeScript. This one app holds the REST API (`/api/v1`) used by the iOS app, the Shortcuts and the portfolio form, plus the web dashboard pages.

## Shared setup

- Postgres on Neon, Drizzle for the schema and migrations.
- Clerk sign-in, with sign-up turned off: only your account.
- Zod schemas in `packages/domain`, shared with the iOS app.
- Vercel Cron: reminders every 15 minutes, a daily job (exchange rates, bills, alerts).
- Vercel Blob for bank and subscription logos.
- Layout: sidebar navigation plus a main area.

## Modules

### 1. Overview
- Safe to spend today, plus the month strip.
- Money this month: spent against budget, top categories.
- Review inbox and new messages (counts and the latest items).
- Today: work day, reminders, bills due.
- Tasks today, learning progress, savings goals.

### 2. Money
- Transactions table: search, filters, edit, delete, export as CSV.
- Add a transaction by hand.
- Categories: add, edit, colour, icon.
- Budgets per month and per category.
- Savings goals: target, monthly amount, expected finish date.
- Monthly report: income, expenses, savings rate, top categories and merchants.

### 3. Subscriptions and bills
- Table of all subscriptions and bills: name, amount, currency, cycle, next due date, account, category, logo.
- Add or edit an item; pause or cancel it.
- Calendar view of the next 30 days.
- Monthly and yearly total cost.
- Automatic match to bank SMS transactions (by merchant and amount), so each payment is marked as paid.
- Alerts: due in 3 days, amount changed, trial ending.
- These count as fixed bills in the safe-to-spend calculation.

### 4. Bank SMS and review inbox
- `POST /api/v1/ingest/sms` for the Shortcut (API key, duplicate check).
- Parser rules per bank: add, edit, test against a sample SMS.
- Review inbox: messages no rule could read; confirm, edit or ignore.
- Re-run the rules over stored messages after a rule changes.

### 5. Banks and accounts (Settings)
- Banks: name, logo, colour, SMS sender names.
- Accounts per bank: number (encrypted, shown masked), last 4 digits, currency, opening balance.
- Cash and wallet accounts.

### 6. Messages (portfolio)
- `POST /api/v1/public/contact` for the portfolio form (Turnstile check, domain allow-list, rate limit).
- Inbox: list, detail, unread, spam.
- Reply (opens Mail), turn into a project with a first task.
- Sites: add the domains whose forms may post.

### 7. Tasks and projects
- Projects: name, area (work, freelance, personal, learning), status, due date.
- Tasks: list and board view, filters, due dates, priority.

### 8. Learning
- The 17 courses, seeded from your Google Sheet, grouped by phase.
- Status, notes, study sessions, hours per week.

### 9. Work days
- Jobs and weekly schedules.
- Month calendar: worked, off, leave, holiday per job.
- Monthly summary per job.

### 10. Reminders
- Create one-time or repeating reminders, optionally linked to a task, bill or course.
- Sent as push notifications through the cron job.

### 11. Settings
- API keys for Shortcuts: create (shown once), scopes, revoke.
- Notification preferences.
- Base currency (EGP) and exchange rates.
- Data export and backups.

## API endpoints (`/api/v1`)

| Area | Endpoints |
| --- | --- |
| Overview | `GET /dashboard` |
| Money | `transactions`, `accounts`, `categories`, `budgets`, `savings-goals`, `money/summary` |
| Subscriptions and bills | `GET/POST /subscriptions`, `PATCH/DELETE /subscriptions/:id`, `POST /subscriptions/:id/paid`, `GET /subscriptions/upcoming` |
| Bank SMS | `POST /ingest/sms`, `review-inbox`, `parser-rules` |
| Banks | `GET/POST /banks`, `PATCH /banks/:id`, `POST /banks/:id/logo` |
| Messages | `POST /public/contact`, `GET /messages`, `PATCH /messages/:id`, `POST /messages/:id/convert`, `contact-sites` |
| Tasks | `projects`, `tasks` |
| Learning | `courses`, `study-sessions` |
| Work | `jobs`, `work-days` |
| Reminders | `reminders`, `push-tokens` |
| Cron | `cron/reminders`, `cron/daily` |

## Database tables added for subscriptions and bills

- `subscriptions`: name, kind (subscription or bill), amount_minor, currency, cycle (monthly or yearly), next_due_on, account_id, category_id, logo_url, merchant_match, trial_ends_on, status (active, paused, cancelled).
- `subscription_payments`: subscription_id, transaction_id, amount_minor, paid_on.

## Build order

1. Foundation: monorepo, database, auth, deploys.
2. Money core and safe-to-spend.
3. Banks, Bank SMS and the review inbox.
4. Overview page.
5. Subscriptions and bills.
6. Portfolio messages.
7. Tasks, learning, work days, reminders.
8. Settings, export, polish.
