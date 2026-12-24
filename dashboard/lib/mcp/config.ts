import "server-only";
import type { ApiKeyScope } from "@life/domain";

/**
 * The MCP connector acts with the rights of an API key on the "AI agent" preset: it reads the planning picture and
 * adds tasks, projects, milestones and payments. It never collects payments or sees client links. Its money tools (tools.ts) read balances and transactions and change or delete one transaction, asking the user first.
 */
export const AGENT_SCOPES = ["tasks:write", "projects:write"] as const satisfies readonly ApiKeyScope[];

export type McpConfig = {
  /** The exact URL clients connect to, such as https://example.com/api/mcp. Clerk checks tokens were issued for it. */
  resourceUrl: string;
  /** The one Clerk user allowed to connect. */
  ownerUserId: string;
};

export type McpConfigResult = { ok: true; config: McpConfig } | { ok: false; reason: string };

/**
 * Reads the connector's settings. The connector stays off (503) unless MCP_ENABLED=1, and refuses to start without
 * OWNER_USER_ID, so a second Clerk user (sign-up left open) can never connect.
 */
export function readMcpConfig(env: Record<string, string | undefined> = process.env): McpConfigResult {
  if (env.MCP_ENABLED !== "1") return { ok: false, reason: "The MCP connector is turned off (MCP_ENABLED is not 1)." };
  const ownerUserId = env.OWNER_USER_ID?.trim();
  if (!ownerUserId) return { ok: false, reason: "The MCP connector needs OWNER_USER_ID." };
  const resourceUrl = env.MCP_RESOURCE_URL?.trim();
  if (!resourceUrl) return { ok: false, reason: "The MCP connector needs MCP_RESOURCE_URL." };
  let url: URL;
  try {
    url = new URL(resourceUrl);
  } catch {
    return { ok: false, reason: "MCP_RESOURCE_URL is not a URL." };
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return { ok: false, reason: "MCP_RESOURCE_URL must use https." };
  return { ok: true, config: { resourceUrl, ownerUserId } };
}

/** The answer when the connector is off or not set up. Says nothing about which setting is missing. */
export function unavailable(): Response {
  return Response.json({ error: { code: "unavailable", message: "The MCP connector is not available" } }, { status: 503 });
}
