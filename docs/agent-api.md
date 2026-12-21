# Agent API: let an agent plan your days and set up projects

An agent (Claude, a script, an automation) can read your open work and write tasks that land on your Tasks tab,
with a start, a deadline and a **Call** button that dials a number.

## 1. Make a key

In the app: More → Settings → Shortcuts → New key → **Agent tasks** (`tasks:write`). From a terminal:

```sh
cd dashboard && npm run apikey -- "Planning agent" tasks:write
```

For an agent that also sets up projects, milestones and payments, use **Settings → API keys → Create key → Preset: AI agent**
(`projects:write` + `tasks:write`), or `npm run apikey -- "Claude agent" projects:write,tasks:write`. The new-key
screen offers a copy-ready brief for the agent. The key (`lk_live_…`) is shown once. Send it as the `X-Api-Key` header. It can only read and add tasks and projects.

## 2. Read the picture

`GET /api/v1/agent/context` returns today's date and timezone, your open **daily tasks** (no project), your open
**project tasks**, and each active project with its milestones and payments still to collect.

## 3. Add tasks

`POST /api/v1/agent/tasks`

```json
{
  "tasks": [
    {
      "title": "Call Mr Hany about the invoice",
      "notes": "He promised the second half this week",
      "startAt": "2026-12-20T09:00:00+02:00",
      "dueAt": "2026-12-20T12:00:00+02:00",
      "priority": "high",
      "ctaPhone": "+20 100 123 4567",
      "ctaLabel": "Call Hany"
    },
    { "title": "Send the design", "projectId": "<project id>", "milestoneId": "<milestone id>", "dueAt": "2026-12-21T17:00:00+02:00" }
  ]
}
```

- `title` is required. Everything else is optional. Up to 50 tasks per call.
- No `projectId`: a **daily** task. With a `projectId` (and optionally a `milestoneId`): a **project** task.
- `startAt` is when to begin, `dueAt` is the deadline. Use ISO times with an offset.
- `ctaPhone` + `ctaLabel` put a button on the task that dials the number (the label defaults to "Call").
- Re-sending a task with the same title and deadline, still open, is skipped, so retries are safe.
- The answer: `{ "created": [...], "skipped": [{ "title", "reason" }] }`. Created tasks have `source: "agent"`.

```sh
curl -X POST https://life-tracker-nine-smoky.vercel.app/api/v1/agent/tasks \
  -H "X-Api-Key: lk_live_…" -H "Content-Type: application/json" \
  -d '{"tasks":[{"title":"Call Hany","dueAt":"2026-12-20T12:00:00+02:00","ctaPhone":"+201001234567","ctaLabel":"Call Hany"}]}'
```

The same key can also `GET /api/v1/tasks` and `GET /api/v1/projects`.

## 4. Create projects, milestones and payments

Needs the `projects:write` scope. Amounts are in **pounds** (`15000`, `2500.50`), in the project's currency (EGP by default).
`GET /api/v1/agent/context` lists your `accounts` (id, name, currency, kind; no balances) so a payment can say where it lands.

`POST /api/v1/agent/projects`

```json
{
  "name": "Silver Screen site",
  "area": "freelance",
  "dueOn": "2027-01-31",
  "income": 30000,
  "budget": 5000,
  "milestones": [
    { "title": "Design", "dueOn": "2026-12-20", "payments": [{ "title": "First half", "amount": 15000, "dueOn": "2026-12-20", "accountId": "<account id>" }] },
    { "title": "Launch", "dueOn": "2027-01-31", "payments": [{ "title": "Second half", "amount": 15000 }] }
  ],
  "payments": [{ "title": "Domain refund", "amount": 250 }]
}
```

- `name` and `area` (`freelance`, …) are required. `milestones`, `payments` (no milestone), `budget`, `income`, `dueOn`, `currency` are optional. Up to 30 milestones and 30 payments.
- Retries are safe: a project with the same name is reused, a milestone with the same title is reused, a payment with the same title, amount and milestone is skipped.
- To add to a project you already have: `POST /api/v1/agent/projects/<id>/plan` with `{ "milestones": [...], "payments": [...] }`.
- The answer: `{ project, created, milestones: [{id,title,created}], payments: [{id,title,amountMinor,milestone,created}] }`.
- Collecting the last payment of a milestone (in the app) marks it done. The agent cannot collect payments, delete anything or read your money; it never sees the client link.

```sh
curl -X POST https://life-tracker-nine-smoky.vercel.app/api/v1/agent/projects \
  -H "X-Api-Key: lk_live_…" -H "Content-Type: application/json" \
  -d '{"name":"Silver Screen site","area":"freelance","milestones":[{"title":"Design","payments":[{"title":"First half","amount":15000}]}]}'
```

## Connect Claude (or another agent)

The dashboard speaks plain HTTPS with an API key, so any agent that can call a URL works: give it the base URL, the
`X-Api-Key` header and the prompt below (Claude with a web or code tool, a script, Zapier, n8n). The Settings key
screen produces this brief for you. For Claude, the MCP connector signs in with your Clerk account instead of a key:
see [mcp-connector.md](mcp-connector.md).

## Prompt for the agent

> You plan my days in the Life app. Use the API at https://life-tracker-nine-smoky.vercel.app with the header
> `X-Api-Key: <key>`. First call `GET /api/v1/agent/context` to see today, my open daily tasks, my project tasks and
> each project's milestones and unpaid payments. Then add tasks with `POST /api/v1/agent/tasks`. Keep daily tasks
> (no `projectId`) separate from project tasks. Give each task a `startAt` and a `dueAt`; when a task is a phone
> call, set `ctaPhone` and a short `ctaLabel` ("Call Hany"). Do not repeat tasks that already exist. Never delete or
> change my money data. Tell me what you added.
>
> When I describe a client job, create it with `POST /api/v1/agent/projects`: the project name and area, the total
> `income`, then milestones with their due dates and the payments under each (amounts in pounds, `accountId` from the
> context). Send it once; if it fails, retry the same body, it will not duplicate. Tell me what was created.
