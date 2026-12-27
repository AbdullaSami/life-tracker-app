import "server-only";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { BASE_CURRENCY, debtState, schemas as S, type ChangeSource, type Debt, type DebtInput, type DebtMove, type DebtMoveInput, type DebtOverview, type DebtPatch } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { createTransaction, deleteTransaction } from "./transactions";

/**
 * I owe: money you borrowed from someone. Borrowing records money into an account and paying back records money
 * out of one, both pointing at the loan (transactions.debt_id), so balances move but neither ever counts as
 * income, spending or saved (see summary.ts). What is still owed is borrowed minus paid back.
 */

const t = schema.transactions;
const d = schema.debts;
type DebtRow = typeof d.$inferSelect;
type TxRow = typeof t.$inferSelect;

const LIST_LIMIT = 50;

const move = (r: TxRow): DebtMove => ({
  id: r.id,
  accountId: r.accountId,
  amountMinor: r.amountMinor,
  currency: r.currency as DebtMove["currency"],
  occurredAt: r.occurredAt.toISOString(),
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
    const borrowedMinor = sum(borrows, "amountMinor");
    const repaidMinor = sum(repayments, "amountMinor");
    const { status, remainingMinor } = debtState({ borrowedMinor, repaidMinor, closed: r.closed });
    return {
      id: r.id,
      lender: r.lender,
      note: r.note,
      currency: r.currency as Debt["currency"],
      borrowedMinor,
      repaidMinor,
      remainingMinor,
      remainingBaseMinor: borrowedMinor ? Math.round((remainingMinor * sum(borrows, "baseAmountMinor")) / borrowedMinor) : 0,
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
  const after = await getDebt(id);
  // Paid it all back: a settled mark is no longer needed, it shows as paid back
  if (loan.closed === "settled" && after.repaidMinor >= after.borrowedMinor) return updateDebt(id, { closed: null });
  return after;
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
