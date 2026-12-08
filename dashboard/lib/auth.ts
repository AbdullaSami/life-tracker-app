import "server-only";
import { auth } from "@clerk/nextjs/server";
import { and, eq, isNull } from "drizzle-orm";
import type { ApiKeyScope } from "@life/domain";
import { getDb, schema } from "@/db";
import { sha256, safeEqual } from "./crypto";
import { env } from "./env";

export type Caller =
  | { kind: "user"; userId: string }
  | { kind: "apiKey"; keyId: string; scopes: ApiKeyScope[] }
  | { kind: "cron" }
  | { kind: "public" };

/** Signed-in Clerk user (web session cookie or the iOS app's Bearer token). */
/** Development only: DEV_SKIP_AUTH=1 lets you use the app locally before Clerk is set up. Never in production. */
export const devSkipAuth = () => process.env.NODE_ENV === "development" && process.env.DEV_SKIP_AUTH === "1";

export async function userCaller(): Promise<Caller | null> {
  if (devSkipAuth()) return { kind: "user", userId: "dev" };
  const { userId } = await auth();
  if (!userId) return null;
  const owner = env.OWNER_USER_ID();
  if (owner && owner !== userId) return null;
  return { kind: "user", userId };
}

/** API key from "X-Api-Key" (Apple Shortcuts). Updates last_used_at. */
export async function apiKeyCaller(req: Request): Promise<Caller | null> {
  const key = req.headers.get("x-api-key");
  if (!key || !key.startsWith("lk_")) return null;
  const db = await getDb();
  const [row] = await db
    .select({ id: schema.apiKeys.id, scopes: schema.apiKeys.scopes })
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.hash, sha256(key)), isNull(schema.apiKeys.revokedAt)))
    .limit(1);
  if (!row) return null;
  await db.update(schema.apiKeys).set({ lastUsedAt: new Date() }).where(eq(schema.apiKeys.id, row.id));
  return { kind: "apiKey", keyId: row.id, scopes: row.scopes };
}

/** Vercel Cron: "Authorization: Bearer <CRON_SECRET>". */
export function isCron(req: Request): boolean {
  const header = req.headers.get("authorization") ?? "";
  return safeEqual(header, `Bearer ${env.CRON_SECRET()}`);
}
