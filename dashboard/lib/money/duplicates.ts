import "server-only";
import { and, eq, gte, inArray, lte, ne, or, sql } from "drizzle-orm";
import { DUPLICATE_WINDOW_HOURS, findDuplicatePairs, isLikelyDuplicate, pairKey, schemas as S, type DuplicateCheck, type DuplicatePair, type Transaction } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest } from "@/lib/api";
import { withSettlements } from "./transactions";

/**
 * Likely duplicates (the rules are in @life/domain duplicates.ts): warn before saving, and list the pairs
 * already saved so they can be fixed or marked fine.
 */

const t = schema.transactions;
const d = schema.duplicateDismissals;
const WINDOW_MS = DUPLICATE_WINDOW_HOURS * 60 * 60 * 1000;

async function dismissedWith(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const db = await getDb();
  const rows = await db.select().from(d).where(or(inArray(d.a, ids), inArray(d.b, ids)));
  return new Set(rows.map((r) => pairKey(r.a, r.b)));
}

/** Saved transactions that look like the same money as the one about to be saved (newest first, up to 5). */
export async function findDuplicates(check: DuplicateCheck): Promise<Transaction[]> {
  const c = S.duplicateCheck.parse(check);
  const db = await getDb();
  let currency = c.currency;
  if (!currency) {
    const [a] = await db.select({ currency: schema.accounts.currency }).from(schema.accounts).where(eq(schema.accounts.id, c.accountId));
    if (!a) throw badRequest("Account not found");
    currency = a.currency as typeof c.currency;
  }
  const at = c.occurredAt ? new Date(c.occurredAt) : new Date();
  const accounts = [c.accountId, ...(c.direction === "transfer" && c.transferAccountId ? [c.transferAccountId] : [])];
  const rows = await db
    .select()
    .from(t)
    .where(
      and(
        eq(t.amountMinor, c.amountMinor),
        eq(t.currency, currency!),
        gte(t.occurredAt, new Date(at.getTime() - WINDOW_MS)),
        lte(t.occurredAt, new Date(at.getTime() + WINDOW_MS)),
        or(inArray(t.accountId, accounts), inArray(t.transferAccountId, accounts)),
        c.excludeId ? ne(t.id, c.excludeId) : undefined,
      ),
    )
    .limit(50);
  const candidate = { ...c, currency: currency!, occurredAt: at, id: c.excludeId };
  const dismissed = c.excludeId ? await dismissedWith([c.excludeId]) : new Set<string>();
  const hits = rows
    .filter((r) => isLikelyDuplicate(candidate, r))
    .filter((r) => !c.excludeId || !dismissed.has(pairKey(c.excludeId, r.id)))
    // An income that settles the expense being edited is linked on purpose
    .filter((r) => !c.excludeId || r.settlesTransactionId !== c.excludeId)
    .sort((a, b) => Math.abs(a.occurredAt.getTime() - at.getTime()) - Math.abs(b.occurredAt.getTime() - at.getTime()))
    .slice(0, 5);
  return withSettlements(hits);
}

/** Pairs among the last `days` days that look like the same money, newest first, minus the ones marked fine. */
export async function listPossibleDuplicates({ days = 60 }: { days?: number } = {}): Promise<DuplicatePair[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(t)
    .where(sql`${t.occurredAt} > now() - make_interval(days => ${days})`);
  // Only amounts that appear more than once can pair up
  const count = new Map<string, number>();
  for (const r of rows) count.set(`${r.amountMinor}:${r.currency}`, (count.get(`${r.amountMinor}:${r.currency}`) ?? 0) + 1);
  const repeated = rows.filter((r) => count.get(`${r.amountMinor}:${r.currency}`)! > 1);
  if (!repeated.length) return [];
  const dismissed = await dismissedWith(repeated.map((r) => r.id));
  const pairs = findDuplicatePairs(repeated, dismissed).slice(0, 20);
  const api = new Map((await withSettlements(pairs.flat())).map((x) => [x.id, x]));
  return pairs.map(([a, b]) => ({ a: api.get(a.id)!, b: api.get(b.id)! }));
}

/** Mark pairs as not duplicates: `id` with each of `others`. */
export async function dismissDuplicates(id: string, others: string[]): Promise<void> {
  const ids = [...new Set(others)].filter((o) => o !== id);
  if (!ids.length) return;
  const db = await getDb();
  const exist = new Set((await db.select({ id: t.id }).from(t).where(inArray(t.id, [id, ...ids]))).map((r) => r.id));
  if (!exist.has(id)) return;
  const values = ids.filter((o) => exist.has(o)).map((o) => (id < o ? { a: id, b: o } : { a: o, b: id }));
  if (values.length) await db.insert(d).values(values).onConflictDoNothing();
}

/** "Not a duplicate" on a flagged pair. */
export async function dismissDuplicatePair(input: { a: string; b: string }): Promise<void> {
  const { a, b } = S.duplicateDismiss.parse(input);
  if (a === b) throw badRequest("Pick two different transactions");
  await dismissDuplicates(a, [b]);
}
