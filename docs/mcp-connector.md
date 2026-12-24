# MCP connector: let Claude plan your days and set up projects

Claude connects to the dashboard at `/api/mcp` as a custom connector. It signs in with your Clerk account through
OAuth, so no `lk_live_` key is ever pasted into a chat. It can do what an **AI agent** key can (`tasks:write` +
`projects:write`), plus read your accounts and transactions and change or delete one transaction.

## Tools

| Tool | Kind | Does |
| --- | --- | --- |
| `get_planning_context` | read | Today, open daily and project tasks, active projects with milestones and open payments, accounts (no balances) |
| `list_tasks` | read | Open tasks, plus tasks done in the last `doneDays` days; `project` to filter |
| `list_projects` | read | Every project, without client share links |
| `add_tasks` | write | Up to 50 tasks, same fields as `POST /api/v1/agent/tasks` |
| `create_project` | write | A project with milestones and payments, same body as `POST /api/v1/agent/projects` |
| `add_project_plan` | write | Milestones and payments for a project you have, like `POST /api/v1/agent/projects/<id>/plan` |
| `list_accounts` | read | Every account with its balance and opening balance (same numbers as the app) |
| `list_transactions` | read | Transactions newest first: account, date range, direction, text filters; with names, and when each was added and changed |
| `update_transaction` | change | One transaction's amount, direction, account, transfer account, category, date, merchant or note, like editing it in the app |
| `delete_transaction` | change | Deletes one transaction, like deleting it in the app |

Each tool calls the same function as the agent API, so validation, duplicate checks and limits are the same.
Amounts are in pounds. Retries add nothing twice. No tool collects a payment or reads client links. Only
`update_transaction` and `delete_transaction` change what is there; they are marked destructive, so Claude asks before
each call. Writes are limited to 30 a minute.

## How sign-in works

1. Claude calls `/api/mcp` with no token and gets `401` with
   `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource/api/mcp"`.
2. That document names your Clerk instance as the authorization server. Claude registers itself there and you sign
   in on Clerk's page.
3. Every call carries the access token. Clerk checks it was issued for `MCP_RESOURCE_URL` (the `aud` claim), and the
   route lets it through only when the user is `OWNER_USER_ID`. Another Clerk user gets `403`.
4. Listing tools needs a token too. Nothing is reported to Clerk's MCP analytics.

## Set up

**Clerk dashboard**, in the instance whose keys the dashboard uses (a `pk_test_` key is the Development instance,
on `*.clerk.accounts.dev`): Agents → MCP servers → Add MCP server. MCP URL: exactly `MCP_RESOURCE_URL`. Tick **Allow
public clients to connect**, then Add server. Adding the first server turns on the `aud` claim; if the instance
already had one, turn on **Include Audience** under OAuth applications → Settings. The protected resource metadata
names the issuer from `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, so nothing about the instance is hardcoded.

**Vercel environment variables** (Production, and Development for local tests):

| Variable | Value |
| --- | --- |
| `MCP_ENABLED` | `1`. Anything else turns the connector off (`503`, and the metadata routes `404`). |
| `MCP_RESOURCE_URL` | `https://life-tracker-nine-smoky.vercel.app/api/mcp`, exactly the URL you add in Claude |
| `OWNER_USER_ID` | Your Clerk user id (`user_…`). Required: without it the connector stays off. |

`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` are already set for the dashboard.

## Check it

Locally: `npm run dev -w dashboard` with `MCP_ENABLED=1` and `MCP_RESOURCE_URL=http://localhost:3000/api/mcp`, then
`npx @modelcontextprotocol/inspector`, transport **Streamable HTTP**, URL `http://localhost:3000/api/mcp`. Go through
the OAuth flow, list the tools, call `get_planning_context`.

In production, after deploy:

```sh
curl -si -X POST https://life-tracker-nine-smoky.vercel.app/api/mcp | grep -i www-authenticate
curl -s https://life-tracker-nine-smoky.vercel.app/.well-known/oauth-protected-resource/api/mcp
```

The first shows the `resource_metadata` challenge; the second returns JSON whose `resource` is exactly the MCP URL.
Preview URLs sit behind Vercel Authentication, so Claude and the Inspector can't reach them.

## Add it in Claude

Claude Duet: Settings → Plugins (or Connections) → Add custom connector. claude.ai: Customize → Connectors → Add
custom connector. Name `Life tracker`, URL `https://life-tracker-nine-smoky.vercel.app/api/mcp`. Sign in with Clerk
and approve. Then set the three write tools to **Needs approval**, so each write shows you its input first.

## Turn it off

Remove the connector in Claude, revoke the grant in Clerk, or set `MCP_ENABLED` to `0` and redeploy.
