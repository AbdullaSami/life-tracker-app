import "server-only";
import { and, asc, desc, eq, inArray, isNull, notExists, sql } from "drizzle-orm";
import { alias as aliasOf } from "drizzle-orm/pg-core";
import { BASE_CURRENCY, debtState, schemas as S, type ChangeSource, type Debt, type DebtInput, type DebtLinkInput, type DebtMove, type DebtMoveInput, type DebtOverview, type DebtPatch, type Transaction } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { patchTransactionRow } from "./history";
import { linkPart } from "./links";
import { createTransaction, deleteTransaction, withSettlements } from "./transactions";

/**
 * I owe: money you borrowed from someone. Borrowing records money into an account and paying back records money
 * out of one, both pointing at the loan (transactions.debt_id), so balances move but neither ever counts as
 * income, spending or saved (see summary.ts). What is still owed is borrowed minus paid back.
 *
 * A repayment can also be money already recorded (an InstaPay or expense from a bank message): it is linked to the
 * loan instead of recording new money, all of it or only part (transactions.link_amount_minor; the rest is still
 * spending).
 */

const t = schema.transactions;
const d = schema.debts;
const alias = aliasOf(t, "settling");
type DebtRow = typeof d.$inferSelect;
type TxRow = typeof t.$inferSelect;

const LIST_LIMIT = 50;

/** The part of a transaction that counts towards its loan. */
const part = (r: TxRow) => r.linkAmountMinor ?? r.amountMinor;

const move = (r: TxRow): DebtMove => ({
  id: r.id,
  accountId: r.accountId,
  amountMinor: part(r),
  totalMinor: r.amountMinor,
  currency: r.currency as DebtMove["currency"],
  occurredAt: r.occurredAt.toISOString(),
  merchant: r.merchant,
  note: r.note,
});

async function build(rows: DebtRow[]): Promise<Debt[]> {
  if (!rows.length) return [];
  const db = await getDb();
  const txs = await db
    .select()
    .from(t)
    .where(inArray(t.debtId, rows.map((r) => r.id)))
    .orderBy(asc(t.occurredAt), asc(t.id));
  const byDebt = new Map<string, TxRow[]>();
  for (const tx of txs) byDebt.set(tx.debtId!, [...(byDebt.get(tx.debtId!) ?? []), tx]);
  return rows.map((r) => {
    const list = byDebt.get(r.id) ?? [];
    // Only money in the loan's currency counts towards it (an account is checked when money is recorded)
    const borrows = list.filter((x) => x.direction === "in" && x.currency === r.currency);
    const repayments = list.filter((x) => x.direction === "out" && x.currency === r.currency);
    const sum = (xs: TxRow[], k: "amountMinor" | "baseAmountMinor") => xs.reduce((s, x) => s + x[k], 0);
    const borrowedMinor = borrows.reduce((s, x) => s + part(x), 0);
    const repaidMinor = repayments.reduce((s, x) => s + part(x), 0);
    const { status, remainingMinor } = debtState({ borrowedMinor, repaidMinor, closed: r.closed });
    return {
      id: r.id,
      lender: r.lender,
      note: r.note,
      currency: r.currency as Debt["currency"],
      borrowedMinor,
      repaidMinor,
      remainingMinor,
      remainingBaseMinor: borrowedMinor ? Math.round((remainingMinor * sum(borrows, "baseAmountMinor")) / sum(borrows, "amountMinor")) : 0,
      status,
      closedAt: r.closedAt ? r.closedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      borrows: borrows.map(move),
      repayments: repayments.map(move),
    };
  });
}

const lastMove = (x: Debt) => [...x.borrows, ...x.repayments].reduce((m, v) => (v.occurredAt > m ? v.occurredAt : m), x.createdAt);
const newestFirst = (a: Debt, b: Debt) => lastMove(b).localeCompare(lastMove(a)) || b.id.localeCompare(a.id);

/** Everything you still owe, per loan and per person, and loans that are paid back, settled or forgiven. */
export async function listDebts(): Promise<DebtOverview> {
  const db = await getDb();
  const rows = await db.select().from(d).orderBy(desc(d.createdAt));
  // A loan whose money records were all deleted shows nothing borrowed: it is left out until money is recorded again
  const all = (await build(rows)).filter((x) => x.borrowedMinor > 0 || x.repaidMinor > 0);
  const open = all.filter((x) => x.status === "open").sort(newestFirst);
  const closed = all.filter((x) => x.status !== "open").sort(newestFirst).slice(0, LIST_LIMIT);
  const people = new Map<string, { lender: string; remainingBaseMinor: number; count: number }>();
  for (const x of open) {
    const key = x.lender.trim().toLowerCase();
    const p = people.get(key) ?? { lender: x.lender.trim(), remainingBaseMinor: 0, count: 0 };
    p.remainingBaseMinor += x.remainingBaseMinor;
    p.count += 1;
    people.set(key, p);
  }
  return {
    open,
    closed,
    people: [...people.values()].sort((a, b) => b.remainingBaseMinor - a.remainingBaseMinor),
    totalRemainingMinor: open.reduce((s, x) => s + x.remainingBaseMinor, 0),
    currency: BASE_CURRENCY,
  };
}

async function debtRow(id: string): Promise<DebtRow> {
  const db = await getDb();
  const [row] = await db.select().from(d).where(eq(d.id, id));
  if (!row) throw notFound("Loan");
  return row;
}

export async function getDebt(id: string): Promise<Debt> {
  return (await build([await debtRow(id)]))[0]!;
}

async function accountFor(accountId: string, currency?: string): Promise<{ currency: string }> {
  const db = await getDb();
  const a = schema.accounts;
  const [acc] = await db.select({ currency: a.currency, archived: a.archived }).from(a).where(eq(a.id, accountId));
  if (!acc) throw badRequest("Account not found");
  if (acc.archived) throw badRequest("That account is archived");
  if (currency && acc.currency !== currency) throw badRequest(`This loan is in ${currency}: pick an account in ${currency}`);
  return acc;
}

/** You borrowed money: the loan, and the money into the account (never income or saved). */
export async function createDebt(input: DebtInput, by: ChangeSource = "system"): Promise<Debt> {
  const data = S.debtInput.parse(input);
  const acc = await accountFor(data.accountId);
  const db = await getDb();
  const [row] = await db.insert(d).values({ lender: data.lender, note: data.note || null, currency: acc.currency }).returning();
  await createTransaction(
    { accountId: data.accountId, direction: "in", amountMinor: data.amountMinor, merchant: data.lender, note: data.note || `Borrowed from ${data.lender}`, occurredAt: data.occurredAt },
    "manual",
    { by, debtId: row!.id },
  );
  return getDebt(row!.id);
}

/** Rename the lender or change the note; settle or forgive by hand, or open it again (closed: null). */
export async function updateDebt(id: string, patch: DebtPatch): Promise<Debt> {
  const data = S.debtPatch.parse(patch);
  const current = await debtRow(id);
  const db = await getDb();
  await db
    .update(d)
    .set({
      lender: data.lender ?? current.lender,
      note: data.note !== undefined ? data.note || null : current.note,
      ...(data.closed !== undefined ? { closed: data.closed, closedAt: data.closed ? new Date() : null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(d.id, id));
  return getDebt(id);
}

/** More money borrowed on the same loan. */
export async function borrowMore(id: string, input: DebtMoveInput, by: ChangeSource = "system"): Promise<Debt> {
  const data = S.debtMoveInput.parse(input);
  const loan = await debtRow(id);
  if (loan.closed) throw badRequest("Open it again before borrowing more on it");
  await accountFor(data.accountId, loan.currency);
  await createTransaction(
    { accountId: data.accountId, direction: "in", amountMinor: data.amountMinor, merchant: loan.lender, note: data.note || `Borrowed from ${loan.lender}`, occurredAt: data.occurredAt },
    "manual",
    { by, debtId: id },
  );
  return getDebt(id);
}

/** You paid back (part of) a loan: money out of an account, never counted as spending. */
export async function repayDebt(id: string, input: DebtMoveInput, by: ChangeSource = "system"): Promise<Debt> {
  const data = S.debtMoveInput.parse(input);
  const loan = await debtRow(id);
  if (loan.closed === "forgiven") throw badRequest("Open it again before paying money back on it");
  await accountFor(data.accountId, loan.currency);
  await createTransaction(
    { accountId: data.accountId, direction: "out", amountMinor: data.amountMinor, merchant: loan.lender, note: data.note || `Paid back to ${loan.lender}`, occurredAt: data.occurredAt },
    "manual",
    { by, debtId: id },
  );
  return afterRepay(id, loan);
}

/** Paid it all back: a settled mark is no longer needed, it shows as paid back. */
async function afterRepay(id: string, loan: DebtRow): Promise<Debt> {
  const after = await getDebt(id);
  if (loan.closed === "settled" && after.repaidMinor >= after.borrowedMinor) return updateDebt(id, { closed: null });
  return after;
}

const CANDIDATE_LIMIT = 60;

/**
 * Money already recorded that could be a repayment on this loan, newest first: money out in the loan's currency
 * that is not on a loan yet, not a balance adjustment, a fee, a bill paid or an expense someone owes you for.
 */
export async function repaymentCandidates(id: string): Promise<Transaction[]> {
  const loan = await debtRow(id);
  const db = await getDb();
  const o = schema.owedExpenses;
  const sp = schema.subscriptionPayments;
  const rows = await db
    .select()
    .from(t)
    .where(
      and(
        eq(t.direction, "out"),
        eq(t.currency, loan.currency),
        isNull(t.debtId),
        eq(t.isAdjustment, false),
        isNull(t.feeForTransactionId),
        notExists(db.select({ x: sql`1` }).from(o).where(eq(o.expenseId, t.id))),
        notExists(db.select({ x: sql`1` }).from(sp).where(eq(sp.transactionId, t.id))),
        notExists(db.select({ x: sql`1` }).from(alias).where(eq(alias.settlesTransactionId, t.id))),
      ),
    )
    .orderBy(desc(t.occurredAt), desc(t.id))
    .limit(CANDIDATE_LIMIT);
  return withSettlements(rows);
}

/**
 * Money already recorded is (part of) a repayment: link it to the loan instead of recording new money. Linking a
 * repayment of this loan again changes how much of it counts. The rest of it is still spending.
 */
export async function linkRepayment(id: string, input: DebtLinkInput, by: ChangeSource = "system"): Promise<Debt> {
  const data = S.debtLinkInput.parse(input);
  const loan = await debtRow(id);
  if (loan.closed === "forgiven") throw badRequest("Open it again before paying money back on it");
  const db = await getDb();
  const [tx] = await db.select().from(t).where(eq(t.id, data.transactionId));
  if (!tx) throw notFound("Transaction");
  if (tx.direction !== "out") throw badRequest("Pick money that went out of an account");
  if (tx.isAdjustment) throw badRequest("A balance adjustment can't pay back a loan");
  if (tx.debtId && tx.debtId !== id) throw badRequest("That money is already on another loan");
  if (tx.currency !== loan.currency) throw badRequest(`This loan is in ${loan.currency}: pick money in ${loan.currency}`);
  if (data.amountMinor > tx.amountMinor) throw badRequest("That's more than the money you picked");
  const [owed] = await db.select({ id: schema.owedExpenses.id }).from(schema.owedExpenses).where(eq(schema.owedExpenses.expenseId, tx.id));
  if (owed) throw badRequest("Someone owes you for that expense, so it can't pay back a loan");
  await patchTransactionRow(tx.id, { debtId: id, linkAmountMinor: linkPart(data.amountMinor, tx.amountMinor) }, by);
  return afterRepay(id, loan);
}

/**
 * A repayment is not on this loan after all: the money stays recorded, as an ordinary expense again (it counts as
 * spending). Money you borrowed is removed with Remove, not here.
 */
export async function unlinkRepayment(id: string, transactionId: string, by: ChangeSource = "system"): Promise<Debt> {
  await debtRow(id);
  const db = await getDb();
  const [tx] = await db.select({ debtId: t.debtId, direction: t.direction }).from(t).where(eq(t.id, transactionId));
  if (!tx || tx.debtId !== id) throw notFound("Repayment");
  if (tx.direction !== "out") throw badRequest("Only money paid back can be unlinked");
  await patchTransactionRow(transactionId, { debtId: null, linkAmountMinor: null }, by);
  return getDebt(id);
}

/**
 * Remove a loan recorded by mistake, with the money it recorded (borrowed and paid back). Each of those stays in
 * its history and can be restored from there, as a plain transaction.
 */
export async function removeDebt(id: string, by: ChangeSource = "system"): Promise<{ ok: true }> {
  await debtRow(id);
  const db = await getDb();
  const txs = await db.select({ id: t.id }).from(t).where(eq(t.debtId, id));
  for (const x of txs) await deleteTransaction(x.id, by);
  await db.delete(d).where(eq(d.id, id));
  return { ok: true };
}
