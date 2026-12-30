import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, notInArray, or } from "drizzle-orm";
import { BASE_CURRENCY, formatMoney, myShare, owedShortMinor, owedState, schemas as S, shareState, splitNames, type ChangeSource, type OwedClose, type OwedInput, type OwedItem, type OwedLinkInput, type OwedOverview, type OwedPaybackInput, type SplitInput, type SplitShare, type Transaction } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { patchTransactionRow } from "./history";
import { linkPart } from "./links";
import { allocatedByTransaction, allocation, freeOf } from "./allocations";
import { createTransaction, withSettlements } from "./transactions";

/**
 * Owed to me: expenses you paid for someone else, what came back (incomes that settle the expense) and what is
 * still owed. Marking an expense never changes the expense or its pay-backs; recording money that came back
 * (recordOwedPayback) adds one such income.
 */

const t = schema.transactions;
const o = schema.owedExpenses;
const sh = schema.expenseSplitShares;
const sp = schema.expenseSplitPaybacks;
const al = schema.paybackAllocations;
type OwedRow = typeof o.$inferSelect;
type TxRow = typeof t.$inferSelect;

const LIST_LIMIT = 50;

async function buildItems(expenses: TxRow[], marks: Map<string, OwedRow>): Promise<OwedItem[]> {
  if (!expenses.length) return [];
  const db = await getDb();
  const ids = expenses.map((e) => e.id);
  const [withPaid, paybacks, shares] = await Promise.all([
    withSettlements(expenses),
    db
      .select({ id: t.id, expenseId: t.settlesTransactionId, merchant: t.merchant, note: t.note, amountMinor: t.amountMinor, linkAmountMinor: t.linkAmountMinor, currency: t.currency, occurredAt: t.occurredAt, accountId: t.accountId })
      .from(t)
      .where(inArray(t.settlesTransactionId, ids))
      .orderBy(asc(t.occurredAt), asc(t.id)),
    db.select().from(sh).where(inArray(sh.expenseId, ids)).orderBy(asc(sh.position), asc(sh.createdAt)),
  ]);
  // Parts of transfers that also paid back other expenses (one transfer for several things)
  const parts = await db
    .select({ a: al, tx: { id: t.id, merchant: t.merchant, note: t.note, amountMinor: t.amountMinor, currency: t.currency, occurredAt: t.occurredAt, accountId: t.accountId } })
    .from(al)
    .innerJoin(t, eq(t.id, al.transactionId))
    .where(inArray(al.expenseId, ids))
    .orderBy(asc(t.occurredAt), asc(t.id));
  // Which person in a split bill each pay-back came from (only a share of the same expense counts)
  const shareOf = new Map(shares.map((r) => [r.id, r.expenseId]));
  const mapped = paybacks.length && shares.length ? await db.select().from(sp).where(inArray(sp.transactionId, paybacks.map((p) => p.id))) : [];
  const personOf = new Map(mapped.filter((m) => shareOf.has(m.shareId)).map((m) => [m.transactionId, m.shareId]));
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
      shareId: personOf.get(p.id) && shareOf.get(personOf.get(p.id)!) === p.expenseId ? personOf.get(p.id)! : null,
    });
    byExpense.set(p.expenseId!, list);
  }
  for (const { a, tx } of parts) {
    const list = byExpense.get(a.expenseId) ?? [];
    list.push({
      id: tx.id,
      merchant: tx.merchant,
      note: tx.note,
      amountMinor: a.amountMinor,
      totalMinor: tx.amountMinor,
      currency: tx.currency as Transaction["currency"],
      occurredAt: tx.occurredAt.toISOString(),
      accountId: tx.accountId,
      shareId: a.shareId && shareOf.get(a.shareId) === a.expenseId ? a.shareId : null,
    });
    list.sort((x, y) => x.occurredAt.localeCompare(y.occurredAt) || x.id.localeCompare(y.id));
    byExpense.set(a.expenseId, list);
  }
  return withPaid.map((expense, i) => {
    const row = expenses[i]!;
    const mark = marks.get(expense.id) ?? null;
    const owedMinor = mark?.amountMinor ?? null;
    const { status, remainingMinor } = owedState({ owedMinor, paidBackMinor: expense.paidBackMinor, closed: mark?.closed ?? null });
    const backs = byExpense.get(expense.id) ?? [];
    const split: SplitShare[] = shares
      .filter((r) => r.expenseId === expense.id)
      .map((r) => {
        const paidBackMinor = backs.filter((p) => p.shareId === r.id).reduce((sum, p) => sum + p.amountMinor, 0);
        return { id: r.id, name: r.name, shareMinor: r.shareMinor, paidBackMinor, ...shareState({ shareMinor: r.shareMinor, paidBackMinor, closed: mark?.closed ?? null }) };
      });
    return {
      expense,
      owedBy: mark?.owedBy ?? null,
      owedMinor,
      paidBackMinor: expense.paidBackMinor,
      remainingMinor,
      remainingBaseMinor: row.amountMinor ? Math.round((remainingMinor * row.baseAmountMinor) / row.amountMinor) : 0,
      status,
      closedAt: mark?.closedAt ? mark.closedAt.toISOString() : null,
      paybacks: backs,
      shares: split,
      myShareMinor: split.length ? myShare(row.amountMinor, split.map((r) => r.shareMinor)) : null,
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
  await clearSplit(expenseId);
  await upsertMark(expenseId, data.owedBy, data.amountMinor);
  return getOwed(expenseId);
}

async function upsertMark(expenseId: string, owedBy: string, amountMinor: number) {
  const db = await getDb();
  await db
    .insert(o)
    .values({ expenseId, owedBy, amountMinor })
    .onConflictDoUpdate({ target: o.expenseId, set: { owedBy, amountMinor, updatedAt: new Date() } });
}

/** The bill is no longer split: its shares go, and the money that came back is no longer tied to a person. */
async function clearSplit(expenseId: string) {
  const db = await getDb();
  const gone = await db.delete(sh).where(eq(sh.expenseId, expenseId)).returning({ id: sh.id });
  if (gone.length) {
    await db.delete(sp).where(inArray(sp.shareId, gone.map((g) => g.id)));
    await db.update(al).set({ shareId: null }).where(inArray(al.shareId, gone.map((g) => g.id)));
  }
}

/**
 * Split the bill between people, you included: each other person's share (an existing share's id keeps what they
 * already gave back). Your share is what is left. Who owes you becomes their names, and what is owed the sum of their
 * shares; a settled or forgiven mark stays as it was. People left out go, with the link to what they gave back (the
 * money itself stays, still paying back the expense).
 */
export async function setSplit(expenseId: string, input: SplitInput): Promise<OwedItem> {
  const { people } = S.splitInput.parse(input);
  const row = await expenseRow(expenseId);
  const total = people.reduce((sum, p) => sum + p.shareMinor, 0);
  if (total > row.amountMinor) throw badRequest("The others' shares add up to more than the expense");
  const db = await getDb();
  const existing = await db.select({ id: sh.id }).from(sh).where(eq(sh.expenseId, expenseId));
  const known = new Set(existing.map((r) => r.id));
  const kept = new Set<string>();
  for (const [position, p] of people.entries()) {
    if (p.id && known.has(p.id) && !kept.has(p.id)) {
      kept.add(p.id);
      await db.update(sh).set({ name: p.name, shareMinor: p.shareMinor, position, updatedAt: new Date() }).where(eq(sh.id, p.id));
    } else {
      await db.insert(sh).values({ expenseId, name: p.name, shareMinor: p.shareMinor, position });
    }
  }
  const dropped = existing.map((r) => r.id).filter((id) => !kept.has(id));
  if (dropped.length) {
    await db.delete(sh).where(inArray(sh.id, dropped));
    await db.delete(sp).where(inArray(sp.shareId, dropped));
    await db.update(al).set({ shareId: null }).where(inArray(al.shareId, dropped));
  }
  await upsertMark(expenseId, splitNames(people.map((p) => p.name)), total);
  return getOwed(expenseId);
}

/** A share of this expense's split bill, or a clear error. */
async function shareOfExpense(expenseId: string, shareId: string | undefined): Promise<{ id: string; name: string } | null> {
  if (!shareId) return null;
  const db = await getDb();
  const [r] = await db.select({ id: sh.id, name: sh.name }).from(sh).where(and(eq(sh.id, shareId), eq(sh.expenseId, expenseId)));
  if (!r) throw badRequest("That person isn't in this bill's split");
  return r;
}

/** The money came from this person in the split (or from nobody in particular). */
async function tieToShare(transactionId: string, shareId: string | null) {
  const db = await getDb();
  if (!shareId) {
    await db.delete(sp).where(eq(sp.transactionId, transactionId));
    return;
  }
  await db.insert(sp).values({ transactionId, shareId }).onConflictDoUpdate({ target: sp.transactionId, set: { shareId } });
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
  await clearSplit(expenseId);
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
  const share = await shareOfExpense(expenseId, data.shareId);
  const categoryId = await settlingCategory(data.categoryId);
  const created = await createTransaction(
    {
      accountId: data.accountId,
      direction: "in",
      amountMinor: data.amountMinor,
      categoryId,
      settlesTransactionId: expense.id,
      merchant: data.merchant || share?.name || mark.owedBy,
      occurredAt: data.occurredAt,
    },
    "manual",
    { by },
  );
  if (share) await tieToShare(created.id, share.id);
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
 * adjustment, with some of it still free. One transfer can pay back several expenses, so money already paying back
 * another one is listed while part of it is free (linkFreeMinor), and money already on this expense too (to change
 * how much of it counts).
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
        or(isNull(t.categoryId), eq(c.settlesExpenses, true), eq(c.kind, "expense")),
      ),
    )
    .orderBy(desc(t.occurredAt), desc(t.id))
    .limit(CANDIDATE_LIMIT * 3);
  const txs = rows.map((r) => r.tx);
  const allocated = await allocatedByTransaction(txs.map((x) => x.id));
  const mine = new Map(
    (await db.select({ id: al.transactionId, v: al.amountMinor }).from(al).where(eq(al.expenseId, expenseId))).map((r) => [r.id, r.v]),
  );
  // Free for this expense: what isn't on other expenses (what is on this one can be changed)
  const free = new Map(
    txs.map((x) => {
      const onThis = x.settlesTransactionId === expenseId;
      return [x.id, freeOf(x, (allocated.get(x.id) ?? 0) - (mine.get(x.id) ?? 0), onThis)];
    }),
  );
  const picked = txs.filter((x) => (free.get(x.id) ?? 0) > 0).slice(0, CANDIDATE_LIMIT);
  return (await withSettlements(picked)).map((x) => ({ ...x, linkFreeMinor: free.get(x.id)! }));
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
  const share = await shareOfExpense(expenseId, data.shareId);
  const db = await getDb();
  const [tx] = await db.select().from(t).where(eq(t.id, data.transactionId));
  if (!tx) throw notFound("Transaction");
  if (tx.direction !== "in") throw badRequest("Pick money that came into an account");
  if (tx.isAdjustment || tx.debtId || tx.projectId) throw badRequest("That money can't pay back an expense");
  if (data.amountMinor > tx.amountMinor) throw badRequest("That's more than the money you picked");
  // One transfer can pay back several expenses: what it already puts on others is not free for this one
  const mine = await allocation(tx.id, expenseId);
  const allocated = ((await allocatedByTransaction([tx.id])).get(tx.id) ?? 0) - (mine?.amountMinor ?? 0);
  const onThis = tx.settlesTransactionId === expenseId;
  const free = freeOf(tx, allocated, onThis);
  if (free === 0) throw badRequest("All of that money already pays back other things");
  if (data.amountMinor > free) throw badRequest(`Only ${formatMoney(free, tx.currency)} of that money is free: the rest already pays back other things`);
  let categoryId = tx.categoryId;
  const settles = categoryId ? (await db.select({ s: schema.categories.settlesExpenses }).from(schema.categories).where(eq(schema.categories.id, categoryId)))[0]?.s : false;
  if (!settles) categoryId = await settlingCategory(undefined);
  if (!tx.settlesTransactionId || onThis) {
    // Its own link: the first expense it pays back
    if (mine) await db.delete(al).where(eq(al.id, mine.id));
    await patchTransactionRow(tx.id, { categoryId, settlesTransactionId: expenseId, linkAmountMinor: linkPart(data.amountMinor, tx.amountMinor) }, by);
    await tieToShare(tx.id, share?.id ?? null);
  } else {
    // It already pays back another expense: this part goes on this one too
    if (categoryId !== tx.categoryId) await patchTransactionRow(tx.id, { categoryId }, by);
    await db
      .insert(al)
      .values({ transactionId: tx.id, expenseId, amountMinor: data.amountMinor, shareId: share?.id ?? null })
      .onConflictDoUpdate({ target: [al.transactionId, al.expenseId], set: { amountMinor: data.amountMinor, shareId: share?.id ?? null } });
  }
  return afterPayback(expenseId, mark, data.settle);
}

/** That money didn't pay back this expense after all: it stays recorded, no longer pointing at the expense. */
export async function unlinkOwedPayback(expenseId: string, transactionId: string, by: ChangeSource = "system"): Promise<OwedItem> {
  await expenseRow(expenseId);
  const db = await getDb();
  const [tx] = await db.select({ settles: t.settlesTransactionId }).from(t).where(eq(t.id, transactionId));
  const part = await allocation(transactionId, expenseId);
  if (!tx || (tx.settles !== expenseId && !part)) throw notFound("Pay-back");
  if (part) await db.delete(al).where(eq(al.id, part.id));
  if (tx.settles === expenseId) {
    await patchTransactionRow(transactionId, { settlesTransactionId: null, linkAmountMinor: null }, by);
    await tieToShare(transactionId, null);
  }
  return getOwed(expenseId);
}
