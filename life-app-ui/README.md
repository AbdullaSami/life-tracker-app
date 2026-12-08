# Life app: UI handoff (HTML)

Static HTML and CSS for every screen of the iOS app and the web dashboard. Use it as the visual spec: match the layout, spacing, colours, type and copy. It is not production code. Rebuild each screen with real components:

- **Web dashboard:** Next.js (App Router) + React. The HTML maps almost one to one.
- **iOS app:** Expo + React Native. Rebuild each screen with native views, using the same tokens and the same component names.

Open `index.html` in a browser to see every screen. No build step and no JavaScript.

## Folder layout

```
index.html            gallery of all screens
shared/
  tokens.css          design tokens: colours (light + dark), spacing, radius, type
  base.css            shared components (both platforms)
  icons.css           icons as CSS masks (names match lucide)
  mobile.css          iOS shell: phone frame, tab bar, add button, sheet
  dashboard.css       web shell: sidebar, page header, grids, tables, board
mobile/               13 iOS screens
dashboard/            12 dashboard pages
```

Each HTML file starts with a comment block giving the **route**, **module**, **API endpoints** and **components** for that screen. Read it first.

## Design tokens

`shared/tokens.css` is the single source. The names match the Figma variables (file "Life App: UI", collection "Life tokens"): `color/nile` is `--color-nile`, `space/16` is `--space-16`.

| Token | Light | Use |
| --- | --- | --- |
| `--color-bg` | #F4F6F4 | App background |
| `--color-surface` | #FFFFFF | Panels, tab bar, sidebar |
| `--color-ink` / `--color-ink-muted` | #1F2A27 / #5E6B67 | Text |
| `--color-line` | #DFE5E2 | Borders, dividers |
| `--color-nile` | #0E6B5C | Primary, money in, under budget |
| `--color-brass` | #A8691A | Savings, waiting for review, due soon |
| `--color-coral` | #B93C2A | Over budget, overdue, price went up |
| `--color-lapis` | #2F5DA8 | Learning |

Each colour has a `-tint` version for fills behind text. Dark values are under `[data-theme="dark"]`.

Type: **IBM Plex Sans** at 400, 500 and 600. Scale: display 56, screen title 28, section 17, body 15, label 13, caption 11. Numbers use tabular figures.

- **Web:** put the tokens in `tailwind.config` (theme.extend.colors and spacing) or in a CSS variables file.
- **iOS:** export the same values from `packages/ui/tokens.ts`. Load the font with `expo-font`.

## Components

The class names in the HTML are the component names to build. Most are used on both platforms.

| Class | Component | Used on |
| --- | --- | --- |
| `.allowance`, `.month-strip`, `.day--under/over/today` | `Allowance`, `MonthStrip` | Home, Overview |
| `.section`, `.section-header`, `.panel` | `Section`, `Panel` | Everywhere |
| `.category-row` + `.bar` (`--share`) | `CategoryRow`, `ProgressBar` | Home, Money, Overview |
| `.transaction-row`, `.amount--in` | `TransactionRow` | Money |
| `.sub-row` | `SubscriptionRow` | Money, Subscriptions |
| `.task-row--done/overdue` | `TaskRow` | Home, Tasks, Overview |
| `.message-row--new/selected` | `MessageRow` | Messages, Overview |
| `.today-item`, `.dot--*` | `TodayItem` | Home, Overview, Reminders |
| `.banner--coral/nile` | `Banner` | Alerts, waiting items |
| `.stat` | `StatTile` | Money, Subscriptions, Learning |
| `.badge--*` | `Badge` | Status everywhere |
| `.btn--primary/ghost/sm/block` | `Button` | Everywhere |
| `.segmented`, `.chips`, `.switch`, `.field`, `.input` | Form controls | Everywhere |
| `.cal`, `.cal__day--worked/leave/holiday/due/paid` | `CalendarMonth` | Work days, Subscriptions |
| `.tabbar`, `.fab`, `.sheet` | iOS shell | iOS |
| `.sidebar`, `.nav-item`, `.table`, `.board`, `.two-pane` | Web shell | Dashboard |

## Screens

### iOS app (`mobile/`)

| File | Route (Expo Router) | Module |
| --- | --- | --- |
| home.html | `app/(tabs)/index.tsx` | Home |
| money.html | `app/(tabs)/money.tsx` | Money |
| add-transaction.html | `app/transaction/new.tsx` (modal) | Money |
| tasks.html | `app/(tabs)/tasks.tsx` | Tasks and projects |
| learning.html | `app/(tabs)/learning.tsx` | Learning |
| more.html | `app/(tabs)/more/index.tsx` | Navigation |
| subscriptions.html | `app/(tabs)/more/subscriptions.tsx` | Subscriptions and bills |
| review-inbox.html | `app/(tabs)/more/review-inbox.tsx` | Bank SMS |
| messages.html | `app/(tabs)/more/messages/index.tsx` | Messages (portfolio) |
| message-detail.html | `app/(tabs)/more/messages/[id].tsx` | Messages (portfolio) |
| work-days.html | `app/(tabs)/more/work-days.tsx` | Work days |
| reminders.html | `app/(tabs)/more/reminders.tsx` | Reminders |
| settings.html | `app/(tabs)/more/settings.tsx` | Settings |

### Web dashboard (`dashboard/`)

| File | Route (Next.js) | Module |
| --- | --- | --- |
| overview.html | `app/(dashboard)/page.tsx` | Overview |
| money.html | `app/(dashboard)/money/page.tsx` | Money |
| subscriptions.html | `app/(dashboard)/subscriptions/page.tsx` | Subscriptions and bills |
| review-inbox.html | `app/(dashboard)/review-inbox/page.tsx` | Bank SMS |
| messages.html | `app/(dashboard)/messages/page.tsx` | Messages (portfolio) |
| tasks.html | `app/(dashboard)/tasks/page.tsx` | Tasks and projects |
| learning.html | `app/(dashboard)/learning/page.tsx` | Learning |
| work-days.html | `app/(dashboard)/work/page.tsx` | Work days |
| reminders.html | `app/(dashboard)/reminders/page.tsx` | Reminders |
| banks.html | `app/(dashboard)/settings/banks/page.tsx` | Banks and accounts |
| parser-rules.html | `app/(dashboard)/settings/parser-rules/page.tsx` | Bank SMS |
| settings.html | `app/(dashboard)/settings/page.tsx` | Settings |

## Rules to keep when building

- **Money:** store integer minor units plus a currency. Show money in with "+" in nile, and money out with a real minus sign (−, U+2212) in ink. Transfers between your own accounts are muted with no sign.
- **Month strip:** one bar per day of the month. A past day is under or over that day's allowance. Today has a brass outline.
- **Bars:** the fill width comes from `--share` (0 to 100). A budget at 80% or more turns coral.
- **Accessibility:** progress bars have `role="progressbar"` and values. Day bars have a text label. Switches use `role="switch"` and `aria-checked`. Keep these in React (Native) as `accessibilityRole` and `accessibilityLabel`. Support Dynamic Type on iOS.
- **Calendars** start on Sunday. Friday and Saturday are off by default.
- **Hover and press states** are not drawn. Use a slightly darker `--color-bg` on hover and the default opacity on press.

## Sample data

All names, amounts, banks (CIB, NBE), messages and dates are realistic placeholders for 8 December 2026. `yourdomain.dev` stands for the portfolio domain. Exchange rates on the Settings page are placeholders.

## Related documents

- `docs/dashboard-implementation.md` and `docs/mobile-app-implementation.md`: modules and features.
- Design doc "Personal Life App: Design": architecture, data model, SMS pipeline, budgeting rules.
- Figma file "Life App: UI": tokens and the first screens.
