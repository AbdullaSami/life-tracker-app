import "server-only";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";

/** Category you last used for this merchant ("AMAZON EG" -> Shopping), or null. */
export async function guessCategory(merchant: string | undefined, direction: "out" | "in" | "transfer" | undefined): Promise<string | null> {
  if (!merchant || direction === "transfer") return null;
  const db = await getDb();
  const t = schema.transactions;
  const [row] = await db
    .select({ categoryId: t.categoryId })
    .from(t)
    .where(and(sql`lower(${t.merchant}) = lower(${merchant})`, isNotNull(t.categoryId), eq(t.direction, direction ?? "out")))
    .orderBy(desc(t.occurredAt))
    .limit(1);
  return row?.categoryId ?? null;
}
