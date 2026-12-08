# Mobile App (iOS): Implementation

Expo + Expo Router, TypeScript. It talks only to the Next.js API (`/api/v1`) using the typed client in `packages/api-client`.

## Shared setup

- Sign in with Clerk: Sign in with Apple and passkeys.
- Data through TanStack Query, with the cache saved on the device so screens open offline.
- Push notifications through Expo Notifications (register the device on first launch).
- Tabs: Home, Money, Tasks, Learning, More.
- A floating + button on every tab: add an expense, task or reminder.
- Accessibility: Dynamic Type, VoiceOver labels, light and dark mode.

## Modules

### 1. Home
- Safe to spend today, plus the month strip (one bar per day).
- Bank messages waiting for review (banner).
- Today: work day, next reminder, bills due soon.
- Money this month: spent against budget, top categories.
- Tasks due today.
- Learning progress.

### 2. Money
- Month summary: income, spent, saved.
- Spending by category, largest first.
- Budget alerts (80% and 100% of a category budget).
- Transactions list: search, filter by bank, account or category.
- Add or edit a transaction (amount, category, account, note).
- Savings goals: progress and expected finish date.

### 3. Subscriptions and bills
- List of subscriptions (Netflix, iCloud, domains) and bills (internet, electricity, rent).
- Each item: name, amount, currency, cycle (monthly or yearly), next due date, account or card, logo.
- "Due in the next 30 days" list.
- Monthly and yearly total cost.
- Mark as paid; paid automatically when a bank SMS transaction matches it.
- Push reminder 3 days before the due date.
- Trial end date and a reminder to cancel.
- Flag when the amount charged differs from the usual amount.

### 4. Review inbox
- Bank messages the parser could not read.
- Confirm the suggested transaction, edit it, or ignore the message.

### 5. Messages (portfolio)
- Contact-form submissions from the portfolio, newest first, with unread markers.
- Message detail: name, email, project type, budget, message.
- Reply (opens Mail), mark as spam, turn into a project.
- Push notification for each new message.

### 6. Tasks and projects
- Tasks due today, overdue and upcoming.
- Add, complete or edit a task (title, project, due date, priority).
- Projects list with open task counts.

### 7. Learning
- 17 courses grouped by phase, with status.
- Change a course's status (not started, in progress, done).
- Log study time (for example "log 30 min").
- Hours this week and overall progress.

### 8. Work days
- This month's work days per job (Splendid Ads, Out Of The Box, freelance).
- Mark a day as worked, off, leave or holiday.

### 9. Reminders
- List of upcoming reminders.
- Add a reminder: one time or repeating.
- Push notification at the reminder time.

### 10. Settings
- Profile and sign out.
- Notifications on or off per module.
- API keys for Shortcuts (view and revoke).

## Apple Shortcuts (set up once on the iPhone)
- **Bank SMS:** a message from a bank sender sends `POST /ingest/sms`.
- **Log cash expense:** dictate an amount and note, sent to `POST /transactions`.

## Release
- EAS Build, then TestFlight for personal use.
