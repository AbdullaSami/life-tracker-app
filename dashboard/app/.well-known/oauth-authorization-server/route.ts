import { authorizationServerMetadataHandler, metadataCorsHandler } from "@clerk/mcp-tools/next";
import { readMcpConfig } from "@/lib/mcp/config";

/** RFC 8414 metadata, relayed from Clerk, for older MCP clients that look for it on this origin. */
const relay = authorizationServerMetadataHandler();

export function GET() {
  if (!readMcpConfig().ok) return new Response("Not found", { status: 404 });
  return relay();
}

export const OPTIONS = metadataCorsHandler();
