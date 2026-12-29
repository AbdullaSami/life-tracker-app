import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, notInArray, or } from "drizzle-orm";
import { BASE_CURRENCY, owedShortMinor, owedState, schemas as S, type ChangeSource, type OwedClose, type OwedInput, type OwedItem, type OwedLinkInput, type OwedOverview, type OwedPaybackInput, type Transaction } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { patchTransactionRow } from "./history";
import { linkPart } from "./links";
import { createTransaction, withSettlements } from "./transactions";

/**
 * Owed to me: expenses you paid for someone else, what came back (incomes that settle the expense) and what is
 * still owed. Marking an expense never changes the expense or its pay-backs; recording money that came back
 * (recordOwedPayback) adds one such income.
 */

const t = schema.transactions;
const o = schema.owedExpenses;
type OwedRow = typeof o.$inferSelect;
type TxRow = typeof t.$inferSelect;

const LIST_LIMIT = 50;

async function buildItems(expenses: TxRow[], marks: Map<string, OwedRow>): Promise<OwedItem[]> {
  if (!expenses.length) return [];
  const db = await getDb();
  const ids = expenses.map((e) => e.id);
  const [withPaid, paybacks] = await Promise.all([
    withSettlements(expenses),
    db
      .select({ id: t.id, expenseId: t.settlesTransactionId, merchant: t.merchant, note: t.note, amountMinor: t.amountMinor, linkAmountMinor: t.linkAmountMinor, currency: t.currency, occurredAt: t.occurredAt, accountId: t.accountId })
      .from(t)
      .where(inArray(t.settlesTransactionId, ids))
      .orderBy(asc(t.occurredAt), asc(t.id)),
  ]);
  const byExpense = new Map<string, OwedItem["paybacks"]>();
  for (const p of paybacks) {
    const list = byExpense.get(p.expenseId!) ?? [];
    list.push({
      id: p.id,
      merchant: p.merchant,
      note: p.note,
      amountMinor: p.linkAmountMinor ?? p.amountMinor,
      totalMinor: p.amountMinor,
      currency: p.currency as Transaction["currency"],
      occurredAt: p.occurredAt.toISOString(),
      accountId: p.accountId,
    });
    byExpense.set(p.expenseId!, list);
  }
  return withPaid.map((expense, i) => {
    const row = expenses[i]!;
    const mark = marks.get(expense.id) ?? null;
    const owedMinor = mark?.amountMinor ?? null;
    const { status, remainingMinor } = owedState({ owedMinor, paidBackMinor: expense.paidBackMinor, closed: mark?.closed ?? null });
    return {
      expense,
      owedBy: mark?.owedBy ?? null,
      owedMinor,
      paidBackMinor: expense.paidBackMinor,
      remainingMinor,
      remainingBaseMinor: row.amountMinor ? Math.round((remainingMinor * row.baseAmountMinor) / row.amountMinor) : 0,
      status,
      closedAt: mark?.closedAt ? mark.closedAt.toISOString() : null,
      paybacks: byExpense.get(expense.id) ?? [],
    };
  });
}

const newestFirst = (a: OwedItem, b: OwedItem) => b.expense.occurredAt.localeCompare(a.expense.occurredAt) || b.expense.id.localeCompare(a.expense.id);

/** Everything owed to you, what was paid back or closed, and expenses money came back for that you never marked. */
export async function listOwed(): Promise<OwedOverview> {
  const db = await getDb();
  const marked = await db
    .select({ mark: o, tx: t })
    .from(o)
    .innerJoin(t, eq(t.id, o.expenseId))
    .where(eq(t.direction, "out"));
  const marks = new Map(marked.map((r) => [r.mark.expenseId, r.mark]));
  const markedIds = [...marks.keys()];

  // Expenses that incomes settle, but nobody said how much is owed
  const settled = await db
    .selectDistinct({ id: t.settlesTransactionId })
    .from(t)
    .where(markedIds.length ? and(isNotNull(t.settlesTransactionId), notInArray(t.settlesTransactionId, markedIds)) : isNotNull(t.settlesTransactionId));
  const unmarkedIds = settled.map((r) => r.id!);
  const unmarkedRows = unmarkedIds.length ? await db.select().from(t).where(and(inArray(t.id, unmarkedIds), eq(t.direction, "out"))) : [];

  const [items, unmarked] = await Promise.all([buildItems(marked.map((r) => r.tx), marks), buildItems(unmarkedRows, new Map())]);
  const open = items.filter((i) => i.status === "open").sort(newestFirst);
  const closed = items.filter((i) => i.status !== "open").sort(newestFirst).slice(0, LIST_LIMIT);
  return {
    open,
    closed,
    unmarked: unmarked.sort(newestFirst).slice(0, LIST_LIMIT),
    totalRemainingMinor: open.reduce((sum, i) => sum + i.remainingBaseMinor, 0),
    currency: BASE_CURRENCY,
  };
}

async function expenseRow(expenseId: string): Promise<TxRow> {
  const db = await getDb();
  const [row] = await db.select().from(t).where(eq(t.id, expenseId));
  if (!row) throw notFound("Expense");
  if (row.direction !== "out") throw badRequest("Only an expense can be owed to you");
  if (row.isAdjustment) throw badRequest("A balance adjustment can't be owed to you");
  if (row.debtId) throw badRequest("Money you paid back on a loan can't be owed to you");
  return row;
}

/** One expense, marked or not. */
export async function getOwed(expenseId: string): Promise<OwedItem> {
  const row = await expenseRow(expenseId);
  const db = await getDb();
  const [mark] = await db.select().from(o).where(eq(o.expenseId, expenseId));
  return (await buildItems([row], mark ? new Map([[expenseId, mark]]) : new Map()))[0]!;
}

/** Mark an expense as paid for someone (or change who owes and how much). Keeps it settled or forgiven if it was. */
export async function setOwed(expenseId: string, input: OwedInput): Promise<OwedItem> {
  const data = S.owedInput.parse(input);
  const row = await expenseRow(expenseId);
  if (data.amountMinor > row.amountMinor) throw badRequest("What is owed can't be more than the expense");
  const db = await getDb();
  await db
    .insert(o)
    .values({ expenseId, owedBy: data.owedBy, amountMinor: data.amountMinor })
    .onConflictDoUpdate({ target: o.expenseId, set: { owedBy: data.owedBy, amountMinor: data.amountMinor, updatedAt: new Date() } });
  return getOwed(expenseId);
}

/** Close it by hand (settled outside the app, or forgiven), or open it again. */
export async function closeOwed(expenseId: string, input: OwedClose): Promise<OwedItem> {
  const { closed } = S.owedClose.parse(input);
  await expenseRow(expenseId);
  const db = await getDb();
  const [updated] = await db
    .update(o)
    .set({ closed, closedAt: closed ? new Date() : null, updatedAt: new Date() })
    .where(eq(o.expenseId, expenseId))
    .returning({ id: o.id });
  if (!updated) throw badRequest("Say who owes you for this expense first");
  return getOwed(expenseId);
}

/** Nobody owes you for this expense after all. Its pay-backs stay as they are. */
export async function removeOwed(expenseId: string): Promise<{ ok: true }> {
  const db = await getDb();
  await db.delete(o).where(eq(o.expenseId, expenseId));
  return { ok: true };
}

/** The income category money that comes back goes in: the one asked for (it must settle expenses), else the first. */
async function settlingCategory(categoryId: string | undefined): Promise<string> {
  const db = await getDb();
  const c = schema.categories;
  const [row] = await db
    .select({ id: c.id })
    .from(c)
    .where(categoryId ? and(eq(c.id, categoryId), eq(c.settlesExpenses, true)) : and(eq(c.kind, "income"), eq(c.settlesExpenses, true)))
    .orderBy(asc(c.sortOrder), asc(c.name))
    .limit(1);
  if (!row) throw badRequest(categoryId ? "That category doesn't settle expenses" : "Add an income category that settles expenses first (Money > Budgets)");
  return row.id;
}

/**
 * Someone gave back (part of) what they owe: record it as income into an account, pointed at the expense, so the
 * account's balance goes up and it is never counted as income. settle: the rest won't come, mark it settled.
 * Once what came back covers what is owed, a settled mark is dropped so it shows as paid back.
 */
export async function recordOwedPayback(expenseId: string, input: OwedPaybackInput, by: ChangeSource = "system"): Promise<OwedItem> {
  const data = S.owedPaybackInput.parse(input);
  const expense = await expenseRow(expenseId);
  const mark = await openMark(expenseId);
  const categoryId = await settlingCategory(data.categoryId);
  await createTransaction(
    {
      accountId: data.accountId,
      direction: "in",
      amountMinor: data.amountMinor,
      categoryId,
      settlesTransactionId: expense.id,
      merchant: data.merchant || mark.owedBy,
      occurredAt: data.occurredAt,
    },
    "manual",
    { by },
  );
  return afterPayback(expenseId, mark, data.settle);
}

/** Covered: no settled mark needed (it shows as paid back). Short and settle: the rest won't come, mark it settled. */
async function afterPayback(expenseId: string, mark: OwedRow, settle: boolean): Promise<OwedItem> {
  const db = await getDb();
  const item = await getOwed(expenseId);
  const covered = owedShortMinor(item) === 0;
  const closed = covered ? null : settle ? "settled" : mark.closed;
  if (closed !== mark.closed) {
    await db.update(o).set({ closed, closedAt: closed ? new Date() : null, updatedAt: new Date() }).where(eq(o.expenseId, expenseId));
    return getOwed(expenseId);
  }
  return item;
}

async function openMark(expenseId: string): Promise<OwedRow> {
  const db = await getDb();
  const [mark] = await db.select().from(o).where(eq(o.expenseId, expenseId));
  if (!mark) throw badRequest("Say who owes you for this expense first");
  if (mark.closed === "forgiven") throw badRequest("Open it again before recording money for it");
  return mark;
}

const CANDIDATE_LIMIT = 60;

/**
 * Money already recorded that could be what came back for this expense, newest first: money in that is not
 * income (no income category, or one that settles expenses), not a project payment, a loan or a balance
 * adjustment, and not paying back another expense.
 */
export async function paybackCandidates(expenseId: string): Promise<Transaction[]> {
  await expenseRow(expenseId);
  const db = await getDb();
  const c = schema.categories;
  const rows = await db
    .select({ tx: t })
    .from(t)
    .leftJoin(c, eq(c.id, t.categoryId))
    .where(
      and(
        eq(t.direction, "in"),
        isNull(t.projectId),
        isNull(t.debtId),
        eq(t.isAdjustment, false),
        isNull(t.settlesTransactionId),
        or(isNull(t.categoryId), eq(c.settlesExpenses, true), eq(c.kind, "expense")),
      ),
    )
    .orderBy(desc(t.occurredAt), desc(t.id))
    .limit(CANDIDATE_LIMIT);
  return withSettlements(rows.map((r) => r.tx));
}

/**
 * Money already recorded is (part of) what came back for this expense: point it at the expense instead of recording
 * new money. It moves to a category that settles expenses, so it is never income. Linking money that already pays
 * this expense back changes how much of it counts.
 */
export async function linkOwedPayback(expenseId: string, input: OwedLinkInput, by: ChangeSource = "system"): Promise<OwedItem> {
  const data = S.owedLinkInput.parse(input);
  await expenseRow(expenseId);
  const mark = await openMark(expenseId);
  const db = await getDb();
  const [tx] = await db.select().from(t).where(eq(t.id, data.transactionId));
  if (!tx) throw notFound("Transaction");
  if (tx.direction !== "in") throw badRequest("Pick money that came into an account");
  if (tx.isAdjustment || tx.debtId || tx.projectId) throw badRequest("That money can't pay back an expense");
  if (tx.settlesTransactionId && tx.settlesTransactionId !== expenseId) throw badRequest("That money already pays back another expense");
  if (data.amountMinor > tx.amountMinor) throw badRequest("That's more than the money you picked");
  let categoryId = tx.categoryId;
  const settles = categoryId ? (await db.select({ s: schema.categories.settlesExpenses }).from(schema.categories).where(eq(schema.categories.id, categoryId)))[0]?.s : false;
  if (!settles) categoryId = await settlingCategory(undefined);
  await patchTransactionRow(tx.id, { categoryId, settlesTransactionId: expenseId, linkAmountMinor: linkPart(data.amountMinor, tx.amountMinor) }, by);
  return afterPayback(expenseId, mark, data.settle);
}

/** That money didn't pay back this expense after all: it stays recorded, no longer pointing at the expense. */
export async function unlinkOwedPayback(expenseId: string, transactionId: string, by: ChangeSource = "system"): Promise<OwedItem> {
  await expenseRow(expenseId);
  const db = await getDb();
  const [tx] = await db.select({ settles: t.settlesTransactionId }).from(t).where(eq(t.id, transactionId));
  if (!tx || tx.settles !== expenseId) throw notFound("Pay-back");
  await patchTransactionRow(transactionId, { settlesTransactionId: null, linkAmountMinor: null }, by);
  return getOwed(expenseId);
}
