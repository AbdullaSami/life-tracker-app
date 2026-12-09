import "server-only";
import { desc, eq } from "drizzle-orm";
import { schemas, type ApiKey, type ApiKeyCreated, type ApiKeyInput } from "@life/domain";
import { getDb, schema } from "@/db";
import { notFound } from "@/lib/api";
import { newApiKey } from "@/lib/crypto";

const k = schema.apiKeys;

const toApi = (r: typeof k.$inferSelect): ApiKey => ({
  id: r.id,
  name: r.name,
  prefix: r.prefix,
  scopes: r.scopes,
  lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
  revokedAt: r.revokedAt?.toISOString() ?? null,
  createdAt: r.createdAt.toISOString(),
});

/** Keys for Apple Shortcuts, newest first (revoked ones too, marked). */
export async function listApiKeys(): Promise<ApiKey[]> {
  const db = await getDb();
  return (await db.select().from(k).orderBy(desc(k.createdAt))).map(toApi);
}

/** Creates a key. The secret is returned this once; only its sha256 is stored. */
export async function createApiKey(input: ApiKeyInput): Promise<ApiKeyCreated> {
  const data = schemas.apiKeyInput.parse(input);
  const { secret, prefix, hash } = newApiKey();
  const db = await getDb();
  const [row] = await db.insert(k).values({ name: data.name, scopes: [...new Set(data.scopes)], prefix, hash }).returning();
  return { ...toApi(row!), secret };
}

/** Revoked keys stop working at once and stay listed. */
export async function revokeApiKey(id: string): Promise<ApiKey> {
  const db = await getDb();
  const [row] = await db.update(k).set({ revokedAt: new Date() }).where(eq(k.id, id)).returning();
  if (!row) throw notFound("API key");
  return toApi(row);
}
