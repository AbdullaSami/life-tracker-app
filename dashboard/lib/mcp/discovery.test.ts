import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as metadata } from "@/app/.well-known/oauth-protected-resource/api/mcp/route";
import { POST as mcpPost } from "@/app/api/mcp/route";

const resourceUrl = "https://life.example.com/api/mcp";
/** A Clerk publishable key names the instance's Frontend API, the issuer: here example.clerk.accounts.dev. */
const publishableKey = `pk_test_${Buffer.from("example.clerk.accounts.dev$").toString("base64").replace(/=+$/, "")}`;

const turnOn = () => {
  vi.stubEnv("MCP_ENABLED", "1");
  vi.stubEnv("OWNER_USER_ID", "user_owner");
  vi.stubEnv("MCP_RESOURCE_URL", resourceUrl);
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", publishableKey);
};

afterEach(() => vi.unstubAllEnvs());

describe("OAuth discovery for /api/mcp", () => {
  it("publishes protected resource metadata for the exact resource URL, naming the Clerk issuer", async () => {
    turnOn();
    const res = await metadata(new Request("https://life.example.com/.well-known/oauth-protected-resource/api/mcp"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      resource: resourceUrl,
      authorization_servers: ["https://example.clerk.accounts.dev"],
      bearer_methods_supported: ["header"],
    });
  });

  it("hides the metadata and the endpoint while the connector is off", async () => {
    turnOn();
    vi.stubEnv("MCP_ENABLED", "0");
    expect((await metadata(new Request("https://life.example.com/.well-known/oauth-protected-resource/api/mcp"))).status).toBe(404);
    const res = await mcpPost(new Request(resourceUrl, { method: "POST", body: "{}" }));
    expect(res.status).toBe(503);
  });

  it("stays off without an owner, so no other Clerk user can connect", async () => {
    turnOn();
    vi.stubEnv("OWNER_USER_ID", "");
    expect((await mcpPost(new Request(resourceUrl, { method: "POST", body: "{}" }))).status).toBe(503);
  });
});
