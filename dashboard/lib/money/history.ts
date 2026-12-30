import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { ChangeAction, ChangeSource, Transaction, TransactionChange, TransactionSnapshot, UndoResult } from "@life/domain";
import { getDb, schema } from "@/db";
import type { TransactionLinks } from "@/db/schema";
import { badRequest, notFound } from "@/lib/api";
import { putBackAllocations } from "./allocations";

/**
 * Transaction history: every add, edit, delete and restore, with the row before and after, and undo.
 *
 * A change can be undone while the transaction is still exactly as that change left it (so an undo never
 * overwrites a later edit). Undo puts back the row from before the change: an edit is reverted, an add is
 * deleted, a delete is restored with the same id (and its links put back). Each undo is a change of its own.
 */

const t = schema.transactions;
const h = schema.transactionChanges;
type Row = typeof t.$inferSelect;
type ChangeRow = typeof h.$inferSelect;

export function snapshot(r: Row): TransactionSnapshot {
  return {
    accountId: r.accountId,
    categoryId: r.categoryId,
    direction: r.direction,
    amountMinor: r.amountMinor,
    currency: r.currency,
    baseAmountMinor: r.baseAmountMinor,
    occurredAt: r.occurredAt.toISOString(),
    merchant: r.merchant,
    note: r.note,
    source: r.source,
    transferAccountId: r.transferAccountId,
    smsMessageId: r.smsMessageId,
    projectId: r.projectId,
    countsAsSavings: r.countsAsSavings,
    settlesTransactionId: r.settlesTransactionId,
    feeForTransactionId: r.feeForTransactionId,
    isAdjustment: r.isAdjustment,
    debtId: r.debtId,
    linkAmountMinor: r.linkAmountMinor,
    createdAt: r.createdAt.toISOString(),
  };
}

const keys: (keyof TransactionSnapshot)[] = [
  "accountId",
  "categoryId",
  "direction",
  "amountMinor",
  "currency",
  "baseAmountMinor",
  "occurredAt",
  "merchant",
  "note",
  "source",
  "transferAccountId",
  "smsMessageId",
  "projectId",
  "countsAsSavings",
  "settlesTransactionId",
  "feeForTransactionId",
  "debtId",
  "linkAmountMinor",
];

/** Same row (by value). Timestamps compare as instants. */
export function sameSnapshot(a: TransactionSnapshot | null, b: TransactionSnapshot | null): boolean {
  if (!a || !b) return a === b;
  // isAdjustment is missing in changes recorded before it existed: missing means false
  return (
    !!a.isAdjustment === !!b.isAdjustment &&
    keys.every((k) => (k === "occurredAt" ? new Date(a[k]).getTime() === new Date(b[k]).getTime() : (a[k] ?? null) === (b[k] ?? null)))
  );
}

export async function recordChange(c: {
  transactionId: string;
  action: ChangeAction;
  source: ChangeSource;
  before: Row | null;
  after: Row | null;
  links?: TransactionLinks;
  undoOf?: string;
}): Promise<ChangeRow | null> {
  const before = c.before ? snapshot(c.before) : null;
  const after = c.after ? snapshot(c.after) : null;
  // An edit that changed nothing is not history
  if (c.action === "update" && sameSnapshot(before, after)) return null;
  const db = await getDb();
  const [row] = await db
    .insert(h)
    .values({ transactionId: c.transactionId, action: c.action, source: c.source, before, after, links: c.links ?? null, undoOf: c.undoOf ?? null })
    .returning();
  return row!;
}

/**
 * Change some columns of a transaction outside the editor (an automatic link, a category filled in), and
 * record it. Returns the new row, or null when the transaction is gone.
 */
export async function patchTransactionRow(id: string, set: Partial<Row>, source: ChangeSource): Promise<Row | null> {
  const db = await getDb();
  const [before] = await db.select().from(t).where(eq(t.id, id));
  if (!before) return null;
  const [after] = await db.update(t).set(set).where(eq(t.id, id)).returning();
  await recordChange({ transactionId: id, action: "update", source, before, after: after! });
  return after!;
}

/** Incomes that settle this expense let go of it (it is being deleted, or is no longer an expense). Returns their ids. */
export async function unlinkSettlements(expenseId: string, source: ChangeSource = "system"): Promise<string[]> {
  const db = await getDb();
  const incomes = await db.select({ id: t.id }).from(t).where(eq(t.settlesTransactionId, expenseId));
  for (const i of incomes) await patchTransactionRow(i.id, { settlesTransactionId: null }, source);
  return incomes.map((i) => i.id);
}

function toApiChange(r: ChangeRow, current: TransactionSnapshot | null | undefined): TransactionChange {
  return {
    id: r.id,
    transactionId: r.transactionId,
    action: r.action,
    source: r.source,
    before: r.before ?? null,
    after: r.after ?? null,
    changedAt: r.changedAt.toISOString(),
    undoOf: r.undoOf,
    undoneAt: r.undoneAt ? r.undoneAt.toISOString() : null,
    canUndo: current !== undefined && !r.undoneAt && sameSnapshot(r.after ?? null, current),
  };
}

async function currentSnapshot(transactionId: string): Promise<TransactionSnapshot | null> {
  const db = await getDb();
  const [row] = await db.select().from(t).where(eq(t.id, transactionId));
  return row ? snapshot(row) : null;
}

/** A transaction's history, newest first. Works for a deleted one too. */
export async function listTransactionHistory(transactionId: string): Promise<TransactionChange[]> {
  const db = await getDb();
  const [rows, current] = await Promise.all([db.select().from(h).where(eq(h.transactionId, transactionId)).orderBy(desc(h.seq)), currentSnapshot(transactionId)]);
  return rows.map((r) => toApiChange(r, current));
}

/** Transactions deleted in the last `days` days and not restored, newest first: their delete, which Restore undoes. */
export async function listDeletedTransactions({ days = 30 }: { days?: number } = {}): Promise<TransactionChange[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(h)
    .where(
      and(
        eq(h.action, "delete"),
        isNull(h.undoneAt),
        sql`${h.changedAt} > now() - make_interval(days => ${days})`,
        sql`not exists (select 1 from ${t} where ${t.id} = ${h.transactionId})`,
      ),
    )
    .orderBy(desc(h.seq))
    .limit(100);
  // A transaction deleted, restored and deleted again shows once (its latest delete)
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(r.transactionId) && seen.add(r.transactionId)).map((r) => toApiChange(r, null));
}

/** Ids that still exist, of those given. */
async function existing(table: typeof schema.accounts | typeof schema.categories | typeof schema.projects | typeof schema.debts | typeof t, ids: (string | null)[]): Promise<Set<string>> {
  const list = ids.filter((v): v is string => !!v);
  if (!list.length) return new Set();
  const db = await getDb();
  const rows = await db.select({ id: table.id }).from(table).where(inArray(table.id, list));
  return new Set(rows.map((r) => r.id));
}

/**
 * Columns for putting a transaction back as it was in `s`. Its accounts must still exist; a category,
 * project or settled expense that is gone is dropped.
 */
async function columnsFor(s: TransactionSnapshot, selfId: string) {
  const accounts = await existing(schema.accounts, [s.accountId, s.transferAccountId]);
  if (!accounts.has(s.accountId) || (s.transferAccountId && !accounts.has(s.transferAccountId))) {
    throw badRequest("An account this transaction used was deleted, so it can't be put back");
  }
  const [cats, projects, expenses, feeFor, debts] = await Promise.all([
    existing(schema.categories, [s.categoryId]),
    existing(schema.projects, [s.projectId]),
    existing(t, [s.settlesTransactionId === selfId ? null : s.settlesTransactionId]),
    existing(t, [s.feeForTransactionId === selfId ? null : (s.feeForTransactionId ?? null)]),
    existing(schema.debts, [s.debtId ?? null]),
  ]);
  return {
    accountId: s.accountId,
    categoryId: s.categoryId && cats.has(s.categoryId) ? s.categoryId : null,
    direction: s.direction,
    amountMinor: s.amountMinor,
    currency: s.currency,
    baseAmountMinor: s.baseAmountMinor,
    occurredAt: new Date(s.occurredAt),
    merchant: s.merchant,
    note: s.note,
    source: s.source,
    transferAccountId: s.transferAccountId,
    smsMessageId: s.smsMessageId,
    projectId: s.projectId && projects.has(s.projectId) ? s.projectId : null,
    countsAsSavings: s.countsAsSavings,
    settlesTransactionId: s.settlesTransactionId && expenses.has(s.settlesTransactionId) ? s.settlesTransactionId : null,
    feeForTransactionId: s.feeForTransactionId && feeFor.has(s.feeForTransactionId) ? s.feeForTransactionId : null,
    isAdjustment: s.isAdjustment ?? false,
    debtId: s.debtId && debts.has(s.debtId) ? s.debtId : null,
    // Only with a link it still has (older history has no such field: all of it)
    linkAmountMinor: (s.debtId && debts.has(s.debtId)) || (s.settlesTransactionId && expenses.has(s.settlesTransactionId)) ? (s.linkAmountMinor ?? null) : null,
  };
}

/** Bring a deleted transaction back with its id, and link back what pointed at it (when nothing else took its place). */
async function restore(id: string, s: TransactionSnapshot, links: TransactionLinks | null, source: ChangeSource, undoOf: string): Promise<Row> {
  const db = await getDb();
  const [row] = await db
    .insert(t)
    .values({ id, ...(await columnsFor(s, id)), createdAt: new Date(s.createdAt) })
    .returning();
  await recordChange({ transactionId: id, action: "restore", source, before: null, after: row!, undoOf });

  if (links?.settledBy?.length && row!.direction === "out") {
    const incomes = await db.select({ id: t.id }).from(t).where(and(inArray(t.id, links.settledBy), isNull(t.settlesTransactionId)));
    for (const i of incomes) await patchTransactionRow(i.id, { settlesTransactionId: id }, "system");
  }
  if (links?.smsMessageIds?.length) {
    await db.update(schema.smsMessages).set({ transactionId: id }).where(and(inArray(schema.smsMessages.id, links.smsMessageIds), isNull(schema.smsMessages.transactionId)));
  }
  if (links?.subscriptionPaymentIds?.length) {
    const p = schema.subscriptionPayments;
    const [taken] = await db.select({ id: p.id }).from(p).where(eq(p.transactionId, id));
    if (!taken) await db.update(p).set({ transactionId: id }).where(and(inArray(p.id, links.subscriptionPaymentIds), isNull(p.transactionId)));
  }
  if (links?.collectionIds?.length) {
    const c = schema.collections;
    await db.update(c).set({ transactionId: id }).where(and(inArray(c.id, links.collectionIds), isNull(c.transactionId)));
  }
  await putBackAllocations(links?.allocations);
  // Fees deleted with it (another bank's ATM fee) come back with it, unless they were already put back
  for (const feeId of links?.feeIds ?? []) {
    const [gone] = await db.select({ id: t.id }).from(t).where(eq(t.id, feeId));
    if (gone) continue;
    const [del] = await db
      .select()
      .from(h)
      .where(and(eq(h.transactionId, feeId), eq(h.action, "delete"), isNull(h.undoneAt)))
      .orderBy(desc(h.seq))
      .limit(1);
    if (!del?.before) continue;
    await restore(feeId, { ...del.before, feeForTransactionId: id }, del.links ?? null, source, del.id);
    await db.update(h).set({ undoneAt: new Date() }).where(eq(h.id, del.id));
  }
  return row!;
}

/**
 * Undo one change. `remove` deletes a transaction the same way the app does (recording it); it is passed in
 * so this module does not import the transactions service.
 */
export async function undoChange(
  changeId: string,
  source: ChangeSource,
  deps: { remove: (id: string, source: ChangeSource, opts: { undoOf: string }) => Promise<void>; toApi: (r: Row) => Promise<Transaction> },
): Promise<UndoResult> {
  const db = await getDb();
  const [change] = await db.select().from(h).where(eq(h.id, changeId));
  if (!change) throw notFound("Change");
  if (change.undoneAt) throw badRequest("This change was already undone");
  const id = change.transactionId;
  const [current] = await db.select().from(t).where(eq(t.id, id));
  if (!sameSnapshot(change.after ?? null, current ? snapshot(current) : null)) {
    throw badRequest("This transaction changed again after that. Undo the newer change first.");
  }

  let row: Row | null = null;
  const target = change.before ?? null;
  if (!target) {
    // Undo an add (or a restore): delete it
    await deps.remove(id, source, { undoOf: change.id });
  } else if (!current) {
    row = await restore(id, target, change.links ?? null, source, change.id);
  } else {
    const cols = await columnsFor(target, id);
    if (current.direction === "out" && cols.direction !== "out") await unlinkSettlements(id);
    const [updated] = await db.update(t).set(cols).where(eq(t.id, id)).returning();
    row = updated!;
    await recordChange({ transactionId: id, action: "update", source, before: current, after: row, undoOf: change.id });
  }
  await db.update(h).set({ undoneAt: new Date() }).where(eq(h.id, change.id));

  const [latest] = await db.select().from(h).where(and(eq(h.transactionId, id), eq(h.undoOf, change.id))).orderBy(desc(h.seq)).limit(1);
  const now = row ? snapshot(row) : null;
  return { change: toApiChange(latest!, now), transaction: row ? await deps.toApi(row) : null };
}
