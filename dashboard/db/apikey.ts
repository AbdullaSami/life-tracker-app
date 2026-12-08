/**
 * Create an API key for Apple Shortcuts (until Settings > API keys arrives in phase 8).
 *   npm run apikey -- "iPhone Shortcuts" ingest:sms,transactions:write
 * The key is printed once; only its SHA-256 hash is stored.
 */
import { createHash, randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { apiKeyScopes, type ApiKeyScope } from "@life/domain";
import * as schema from "./schema";
import { openPglite } from "./pglite";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (dashboard/.env.local)");
  const [name = "iPhone Shortcuts", scopeArg = "ingest:sms,transactions:write"] = process.argv.slice(2);
  const scopes = scopeArg.split(",").map((s) => s.trim()) as ApiKeyScope[];
  const bad = scopes.filter((s) => !apiKeyScopes.includes(s));
  if (bad.length) throw new Error(`Unknown scope ${bad.join(", ")}. Use: ${apiKeyScopes.join(", ")}`);

  const db = url.startsWith("pglite:") ? await openPglite(url.slice("pglite:".length)) : (drizzle(neon(url), { schema, casing: "snake_case" }) as unknown as Awaited<ReturnType<typeof openPglite>>);
  const secret = `lk_live_${randomBytes(24).toString("base64url")}`;
  await db.insert(schema.apiKeys).values({ name, prefix: secret.slice(0, 12), hash: createHash("sha256").update(secret).digest("hex"), scopes });
  console.log(`\nAPI key "${name}" (${scopes.join(", ")}):\n\n  ${secret}\n\nCopy it now: it is not shown again. Send it as the X-Api-Key header.\n`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  });
