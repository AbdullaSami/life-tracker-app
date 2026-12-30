import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { TransactionLinks } from "@/db/schema";

/**
 * One transfer that paid back several expenses (Owed to me). A transaction's own link (settles_transaction_id, all
 * of it or link_amount_minor) covers one expense; each payback_allocations row puts another part of it on another
 * expense. What is still free to link is the amount minus both.
 */

const t = schema.transactions;
const a = schema.paybackAllocations;
type Allocation = NonNullable<TransactionLinks["allocations"]>[number];

/** Per expense: what other transfers' allocations paid back, in the base currency at each transfer's own rate. */
export async function allocatedBaseByExpense(expenseIds: string[]): Promise<Map<string, number>> {
  if (!expenseIds.length) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ id: a.expenseId, v: sql<string>`sum(round(${a.amountMinor}::numeric * ${t.baseAmountMinor} / ${t.amountMinor}))::bigint` })
    .from(a)
    .innerJoin(t, eq(t.id, a.transactionId))
    .where(inArray(a.expenseId, expenseIds))
    .groupBy(a.expenseId);
  return new Map(rows.map((r) => [r.id, Number(r.v)]));
}

/** SQL: what allocations paid back of the expense with this id column, in the base currency. */
export const allocatedBaseSql = (expenseId: unknown) =>
  sql`coalesce((select sum(round(pa.amount_minor::numeric * x.base_amount_minor / x.amount_minor)) from ${a} pa join ${t} x on x.id = pa.transaction_id where pa.expense_id = ${expenseId}), 0)`;

/** Per transaction: how much of it its allocations already put on expenses. */
export async function allocatedByTransaction(transactionIds: string[]): Promise<Map<string, number>> {
  if (!transactionIds.length) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ id: a.transactionId, v: sql<string>`sum(${a.amountMinor})::bigint` })
    .from(a)
    .where(inArray(a.transactionId, transactionIds))
    .groupBy(a.transactionId);
  return new Map(rows.map((r) => [r.id, Number(r.v)]));
}

/** What is still free to link of money in: the amount minus its own link and its allocations (except to `skip`). */
export function freeOf(tx: { amountMinor: number; settlesTransactionId: string | null; linkAmountMinor: number | null }, allocated: number, skipOwnLink = false): number {
  const own = tx.settlesTransactionId && !skipOwnLink ? (tx.linkAmountMinor ?? tx.amountMinor) : 0;
  return Math.max(0, tx.amountMinor - own - allocated);
}

/** Allocation rows on either side of a transaction that is being deleted: removed, and returned for its history. */
export async function takeAllocations(id: string): Promise<Allocation[]> {
  const db = await getDb();
  const rows = await db
    .delete(a)
    .where(or(eq(a.transactionId, id), eq(a.expenseId, id)))
    .returning({ transactionId: a.transactionId, expenseId: a.expenseId, amountMinor: a.amountMinor, shareId: a.shareId });
  return rows;
}

/** Put allocations back with a restored transaction, when both sides exist and the pair isn't there again. */
export async function putBackAllocations(rows: Allocation[] | undefined): Promise<void> {
  if (!rows?.length) return;
  const db = await getDb();
  for (const r of rows) {
    const there = await db.select({ id: t.id }).from(t).where(inArray(t.id, [r.transactionId, r.expenseId]));
    if (there.length < 2) continue;
    await db.insert(a).values(r).onConflictDoNothing();
  }
}

/** Money that is no longer money in can't pay anything back: its allocations go. */
export async function dropAllocationsOf(transactionId: string): Promise<void> {
  const db = await getDb();
  await db.delete(a).where(eq(a.transactionId, transactionId));
}

export async function allocation(transactionId: string, expenseId: string) {
  const db = await getDb();
  const [row] = await db.select().from(a).where(and(eq(a.transactionId, transactionId), eq(a.expenseId, expenseId)));
  return row ?? null;
}
