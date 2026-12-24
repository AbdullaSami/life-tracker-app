import "server-only";
import { createMcpHandler } from "mcp-handler";
import { clerkInstrumentHandler, isClerkAuthInfo, type McpAuthOptions } from "@clerk/mcp-tools/next";
import type { McpConfig } from "./config";
import { registerTools } from "./tools";

const INSTRUCTIONS =
  "Life tracker: plan the user's days and set up client projects. Call get_planning_context first. Times are ISO with the user's offset (from the context's timezone). Money amounts are in pounds, not piastres. Retries are safe: tasks, projects, milestones and payments are not added twice. list_accounts gives balances and list_transactions the transactions behind them. update_transaction and delete_transaction change the user's money records: ask the user before each one. You cannot collect payments or delete anything else.";

/** Browser-based clients (MCP Inspector) need to read the 401 challenge and send these headers. Tokens, no cookies. */
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

export function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS_HEADERS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export const preflight = () => new Response(null, { status: 204, headers: CORS_HEADERS });

/** True only for a token Clerk verified (audience = this endpoint) that belongs to the owner. */
export function isOwner(authInfo: unknown, ownerUserId: string): boolean {
  return isClerkAuthInfo(authInfo as Parameters<typeof isClerkAuthInfo>[0]) && (authInfo as { extra: { userId: string } }).extra.userId === ownerUserId;
}

const notOwner = () =>
  Response.json({ error: { code: "forbidden", message: "This connector belongs to another account" } }, { status: 403 });

/**
 * The /api/mcp route: Clerk verifies the OAuth access token (audience = resourceUrl), then only the owner reaches the
 * MCP server. Every request needs a token, listing tools included. Nothing is reported to Clerk.
 * `clerkClient` is for tests; production uses the one from @clerk/nextjs/server (CLERK_SECRET_KEY).
 */
export function createMcpRoute(config: McpConfig, opts: { clerkClient?: McpAuthOptions["clerkClient"] } = {}) {
  const mcp = createMcpHandler((server) => registerTools(server), {
    serverInfo: { name: "life-tracker", version: "1.0.0" },
    instructions: INSTRUCTIONS,
  });
  const route = clerkInstrumentHandler((req, { authInfo }) => (isOwner(authInfo, config.ownerUserId) ? mcp(req) : notOwner()), {
    resourceUrl: config.resourceUrl,
    discoverable: false,
    reporting: false,
    ...(opts.clerkClient ? { clerkClient: opts.clerkClient } : {}),
  });
  return async (req: Request) => withCors(await route(req));
}
