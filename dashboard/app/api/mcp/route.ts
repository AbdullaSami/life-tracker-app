import { readMcpConfig, unavailable, type McpConfig } from "@/lib/mcp/config";
import { createMcpRoute, preflight, withCors } from "@/lib/mcp/handler";

/**
 * MCP connector for Claude (custom connector URL: <MCP_RESOURCE_URL>). Signed in with the dashboard's Clerk account
 * through OAuth; only OWNER_USER_ID may connect. Off unless MCP_ENABLED=1. See docs/mcp-connector.md.
 */

let cached: { key: string; route: (req: Request) => Promise<Response> } | undefined;

function routeFor(config: McpConfig) {
  const key = `${config.resourceUrl}|${config.ownerUserId}`;
  if (cached?.key !== key) cached = { key, route: createMcpRoute(config) };
  return cached.route;
}

async function handle(req: Request): Promise<Response> {
  const result = readMcpConfig();
  if (!result.ok) {
    console.warn(`[mcp] ${result.reason}`);
    return withCors(unavailable());
  }
  return routeFor(result.config)(req);
}

export { handle as GET, handle as POST, handle as DELETE, preflight as OPTIONS };

export const maxDuration = 60;
