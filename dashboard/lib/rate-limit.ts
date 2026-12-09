import "server-only";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { rowsOf } from "@/lib/money/accounts";

/**
 * Fixed-window counter in Postgres (rate_limits). Returns true when this hit is allowed.
 * One statement, so two requests at once cannot both slip past the limit.
 */
export async function hitRateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const db = await getDb();
  const r = schema.rateLimits;
  const now = new Date();
  const windowStart = new Date(now.getTime() - windowMs);
  const result = await db.execute(sql`
    insert into ${r} (key, window_start, count) values (${key}, ${now}, 1)
    on conflict (key) do update set
      count = case when ${r.windowStart} < ${windowStart} then 1 else ${r.count} + 1 end,
      window_start = case when ${r.windowStart} < ${windowStart} then ${now} else ${r.windowStart} end
    returning count`);
  const [row] = rowsOf<{ count: number }>(result);
  return Number(row?.count ?? 1) <= limit;
}
