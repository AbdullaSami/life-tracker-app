import { metadataCorsHandler, protectedResourceMetadataHandler } from "@clerk/mcp-tools/next";
import { readMcpConfig } from "@/lib/mcp/config";

/**
 * RFC 9728 protected resource metadata for /api/mcp. The 401 from /api/mcp points here; it names the Clerk instance
 * (from NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) as the authorization server. Not found while the connector is off.
 */
export function GET(req: Request) {
  const result = readMcpConfig();
  if (!result.ok) return new Response("Not found", { status: 404 });
  return protectedResourceMetadataHandler({ resourceUrl: result.config.resourceUrl, properties: { resource_name: "Life tracker" } })(req);
}

export const OPTIONS = metadataCorsHandler();
