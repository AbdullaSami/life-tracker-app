import "server-only";
import { and, desc, eq, ilike, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { schemas as S, ATM_FEE_CURRENCY, ATM_FEE_MERCHANT, atmFeeNote, atmFromNote, canHaveAtmFee, OTHER_BANK_ATM_FEE_MINOR, parseAmountToMinor, todayIn, type ChangeSource, type List, type Transaction, type TransactionInput, type TransactionPatch, type TransactionQuery, type QuickExpenseInput, type UndoResult } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { defaultCashAccountId } from "./accounts";
import { toBaseMinor } from "./rates";
import { linkCollectionPayment } from "@/lib/collections";
import { recordChange, undoChange, unlinkSettlements } from "./history";
import { dismissDuplicates } from "./duplicates";
import { bankFeesCategoryId } from "./categories";
import { INSTAPAY_FEE_MERCHANT, instapaySentMessages } from "./instapay";
import { linkedBase, linkPart } from "./links";
import { allocatedBaseByExpense, allocatedBaseSql, dropAllocationsOf, takeAllocations } from "./allocations";

const t = schema.transactions;
type Row = typeof t.$inferSelect;

export const toApiTransaction = (r: Row): Transaction => ({
  id: r.id,
  accountId: r.accountId,
  categoryId: r.categoryId,
  direction: r.direction,
  amountMinor: r.amountMinor,
  currency: r.currency as Transaction["currency"],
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
  settles: null,
  paidBackMinor: 0,
  feeForTransactionId: r.feeForTransactionId,
  atmFee: null,
  isAdjustment: r.isAdjustment,
  debtId: r.debtId,
  linkAmountMinor: r.linkAmountMinor,
});

/**
 * Transactions with their settlement details: for an income that settles an expense, that expense; for an
 * expense, how much has been paid back so far (incomes pointing at it, converted at the expense's own rate).
 */
export async function withSettlements(rows: Row[]): Promise<Transaction[]> {
  const out = rows.map(toApiTransaction);
  const expenseIds = rows.filter((r) => r.direction === "out").map((r) => r.id);
  const linkedIds = [...new Set(rows.map((r) => r.settlesTransactionId).filter((v): v is string => !!v))];
  const transferIds = rows.filter((r) => r.direction === "transfer").map((r) => r.id);
  // Money sent from a bank message: was it an InstaPay transfer (you may have got cash for it)?
  const smsIds = rows.filter((r) => r.direction !== "in" && r.merchant !== INSTAPAY_FEE_MERCHANT).map((r) => r.smsMessageId);
  if (!expenseIds.length && !linkedIds.length && !transferIds.length && !smsIds.some(Boolean)) return out;
  const db = await getDb();
  const [paid, allocated, linked, fees, instapay] = await Promise.all([
    expenseIds.length
      ? db
          .select({ id: t.settlesTransactionId, v: sql<string>`sum(${linkedBase(t)})::bigint` })
          .from(t)
          .where(inArray(t.settlesTransactionId, expenseIds))
          .groupBy(t.settlesTransactionId)
      : [],
    allocatedBaseByExpense(expenseIds),
    linkedIds.length
      ? db
          .select({ id: t.id, merchant: t.merchant, note: t.note, amountMinor: t.amountMinor, currency: t.currency, occurredAt: t.occurredAt })
          .from(t)
          .where(inArray(t.id, linkedIds))
      : [],
    transferIds.length
      ? db.select({ id: t.id, for: t.feeForTransactionId, amountMinor: t.amountMinor, currency: t.currency }).from(t).where(inArray(t.feeForTransactionId, transferIds))
      : [],
    instapaySentMessages(smsIds),
  ]);
  const feeOf = new Map(fees.map((f) => [f.for!, { id: f.id, amountMinor: f.amountMinor, currency: f.currency as Transaction["currency"] }]));
  const paidBase = new Map(paid.map((p) => [p.id!, Number(p.v)]));
  const expense = new Map(linked.map((e) => [e.id, { ...e, currency: e.currency as Transaction["currency"], occurredAt: e.occurredAt.toISOString() }]));
  return out.map((tx, i) => {
    const r = rows[i]!;
    const base = (paidBase.get(r.id) ?? 0) + (allocated.get(r.id) ?? 0);
    return {
      ...tx,
      settles: r.settlesTransactionId ? (expense.get(r.settlesTransactionId) ?? null) : null,
      paidBackMinor: base && r.baseAmountMinor ? Math.round((base * r.amountMinor) / r.baseAmountMinor) : 0,
      atmFee: feeOf.get(r.id) ?? null,
      ...(r.smsMessageId && instapay.has(r.smsMessageId) ? { instapay: true } : {}),
    };
  });
}

/**
 * The expense an income settles, checked: only income in a category that settles expenses can point at one,
 * and it must point at an expense. Returns null when the transaction doesn't qualify (the link is dropped).
 */
async function settlementLink(direction: Row["direction"], categoryId: string | null, settlesTransactionId: string | null | undefined, selfId?: string): Promise<string | null> {
  if (!settlesTransactionId) return null;
  const db = await getDb();
  let qualifies = false;
  if (direction === "in" && categoryId) {
    const [c] = await db.select({ settles: schema.categories.settlesExpenses }).from(schema.categories).where(eq(schema.categories.id, categoryId));
    qualifies = !!c?.settles;
  }
  if (!qualifies) throw badRequest("Only income in a category that settles expenses can point at an expense");
  if (settlesTransactionId === selfId) throw badRequest("A transaction can't settle itself");
  const [target] = await db.select({ direction: t.direction }).from(t).where(eq(t.id, settlesTransactionId));
  if (!target) throw badRequest("The expense it settles was not found");
  if (target.direction !== "out") throw badRequest("Pick an expense for the income to settle");
  return settlesTransactionId;
}

/** Keeps a link only while the transaction still qualifies (income in a settling category); never throws. */
async function keepLink(direction: Row["direction"], categoryId: string | null, current: string | null): Promise<string | null> {
  if (!current || direction !== "in" || !categoryId) return null;
  const db = await getDb();
  const [c] = await db.select({ settles: schema.categories.settlesExpenses }).from(schema.categories).where(eq(schema.categories.id, categoryId));
  return c?.settles ? current : null;
}

/**
 * Expenses an income can settle: the ones not fully paid back yet, newest first (up to 100), plus `include`
 * (the expense an income already points at, so it stays pickable).
 */
export async function listSettleableExpenses({ include }: { include?: string } = {}): Promise<Transaction[]> {
  const db = await getDb();
  const i = alias(t, "settling");
  const paid = sql`(coalesce(sum(${linkedBase(i)}), 0) + ${allocatedBaseSql(t.id)})`;
  const rows = await db
    .select({ tx: t })
    .from(t)
    .leftJoin(i, eq(i.settlesTransactionId, t.id))
    .where(and(eq(t.direction, "out"), eq(t.isAdjustment, false), isNull(t.debtId)))
    .groupBy(t.id)
    .having(include ? or(sql`${paid} < ${t.baseAmountMinor}`, eq(t.id, include)) : sql`${paid} < ${t.baseAmountMinor}`)
    .orderBy(desc(t.occurredAt), desc(t.id))
    .limit(100);
  return withSettlements(rows.map((r) => r.tx));
}

/** Calendar date of a timestamp in your timezone, as SQL. */
export const localDate = (tz: string) => sql<string>`(${t.occurredAt} at time zone ${tz})::date`;

// Cursor = "<occurredAt ISO>|<id>" (newest first)
const encodeCursor = (r: Row) => Buffer.from(`${r.occurredAt.toISOString()}|${r.id}`).toString("base64url");
function decodeCursor(c: string): { at: Date; id: string } | null {
  const [at, id] = Buffer.from(c, "base64url").toString().split("|");
  return at && id ? { at: new Date(at), id } : null;
}

async function filters(q: Omit<TransactionQuery, "cursor" | "limit">): Promise<SQL[]> {
  const { timezone } = await getSettings();
  const where: SQL[] = [];
  if (q.q) {
    const like = `%${q.q.replace(/[%_]/g, "\\$&")}%`;
    where.push(or(ilike(t.merchant, like), ilike(t.note, like))!);
  }
  if (q.accountId) where.push(or(eq(t.accountId, q.accountId), eq(t.transferAccountId, q.accountId))!);
  if (q.bankId) {
    where.push(inArray(t.accountId, (await getDb()).select({ id: schema.accounts.id }).from(schema.accounts).where(eq(schema.accounts.bankId, q.bankId))));
  }
  if (q.categoryId) where.push(eq(t.categoryId, q.categoryId));
  if (q.projectId) where.push(eq(t.projectId, q.projectId));
  if (q.direction) where.push(eq(t.direction, q.direction));
  if (q.source) where.push(eq(t.source, q.source));
  if (q.month) {
    where.push(sql`to_char(${localDate(timezone)}, 'YYYY-MM') = ${q.month}`);
  } else {
    if (q.from) where.push(sql`${localDate(timezone)} >= ${q.from}::date`);
    if (q.to) where.push(sql`${localDate(timezone)} <= ${q.to}::date`);
  }
  return where;
}

export async function listTransactions(query: TransactionQuery): Promise<List<Transaction>> {
  const q = S.transactionQuery.parse(query);
  const db = await getDb();
  const where = await filters(q);
  if (q.cursor) {
    const c = decodeCursor(q.cursor);
    if (!c) throw badRequest("Invalid cursor");
    where.push(or(lt(t.occurredAt, c.at), and(eq(t.occurredAt, c.at), lt(t.id, c.id)))!);
  }
  const rows = await db
    .select()
    .from(t)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(t.occurredAt), desc(t.id))
    .limit(q.limit + 1);
  const page = rows.slice(0, q.limit);
  return { items: await withSettlements(page), nextCursor: rows.length > q.limit ? encodeCursor(page[page.length - 1]!) : null };
}

export async function getTransaction(id: string): Promise<Transaction> {
  const db = await getDb();
  const [row] = await db.select().from(t).where(eq(t.id, id));
  if (!row) throw notFound("Transaction");
  return (await withSettlements([row]))[0]!;
}

async function accountCurrency(accountId: string): Promise<string> {
  const db = await getDb();
  const [a] = await db.select({ currency: schema.accounts.currency }).from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!a) throw badRequest("Account not found");
  return a.currency;
}

/** Who made a change when the caller doesn't say: bank messages and Shortcuts are themselves, the rest is automatic. */
const defaultBy = (source: Row["source"]): ChangeSource => (source === "sms" ? "sms" : source === "shortcut" ? "shortcut" : "system");

export async function createTransaction(
  input: TransactionInput,
  source: Row["source"] = "manual",
  opts: { smsMessageId?: string; by?: ChangeSource; feeForTransactionId?: string; adjustment?: boolean; debtId?: string } = {},
): Promise<Transaction> {
  const data = S.transactionInput.parse(input);
  if (data.direction === "transfer" && data.transferAccountId === data.accountId) throw badRequest("Pick two different accounts for a transfer");
  const occurredAt = data.occurredAt ? new Date(data.occurredAt) : new Date();
  const currency = data.currency ?? (await accountCurrency(data.accountId));
  const { timezone } = await getSettings();
  const categoryId = data.direction === "transfer" ? null : (data.categoryId ?? null);
  const settlesTransactionId = await settlementLink(data.direction, categoryId, data.settlesTransactionId);
  const db = await getDb();
  const [row] = await db
    .insert(t)
    .values({
      accountId: data.accountId,
      categoryId,
      direction: data.direction,
      amountMinor: data.amountMinor,
      currency,
      baseAmountMinor: await toBaseMinor(data.amountMinor, currency, todayIn(timezone, occurredAt)),
      occurredAt,
      merchant: data.merchant?.trim() || null,
      note: data.note?.trim() || null,
      source,
      transferAccountId: data.direction === "transfer" ? data.transferAccountId! : null,
      smsMessageId: opts.smsMessageId ?? null,
      projectId: data.direction === "transfer" ? null : (data.projectId ?? null),
      // A balance adjustment never counts as saved (see isAdjustment)
      countsAsSavings: opts.adjustment ? false : (data.countsAsSavings ?? true),
      settlesTransactionId,
      feeForTransactionId: opts.feeForTransactionId ?? null,
      isAdjustment: opts.adjustment ?? false,
      debtId: data.direction === "transfer" ? null : (opts.debtId ?? null),
    })
    .returning();
  await recordChange({ transactionId: row!.id, action: "create", source: opts.by ?? defaultBy(source), before: null, after: row! });
  if (data.atmFee) await syncAtmFee(row!, true, opts.by ?? defaultBy(source));
  if (data.notDuplicateOf?.length) await dismissDuplicates(row!.id, data.notDuplicateOf);
  if (data.collectionId) {
    await linkCollectionPayment(data.collectionId, row!);
    return getTransaction(row!.id);
  }
  return (await withSettlements([row!]))[0]!;
}

export async function updateTransaction(id: string, patch: TransactionPatch, by: ChangeSource = "system"): Promise<Transaction> {
  const data = S.transactionPatch.parse(patch);
  const db = await getDb();
  const [current] = await db.select().from(t).where(eq(t.id, id));
  if (!current) throw notFound("Transaction");

  const next = { ...current, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) } as Row & { occurredAt: Date | string };
  const occurredAt = data.occurredAt ? new Date(data.occurredAt) : current.occurredAt;
  if (next.direction === "transfer" && !next.transferAccountId) throw badRequest("A transfer needs the account it goes to");
  if (next.direction === "transfer" && next.transferAccountId === next.accountId) throw badRequest("Pick two different accounts for a transfer");

  const categoryId = next.direction === "transfer" ? null : next.categoryId;
  const settlesTransactionId =
    data.settlesTransactionId !== undefined
      ? await settlementLink(next.direction, categoryId, data.settlesTransactionId, id)
      : await keepLink(next.direction, categoryId, current.settlesTransactionId);
  // An expense that became something else can no longer be settled: incomes pointing at it let go.
  if (current.direction === "out" && next.direction !== "out") await unlinkSettlements(id);
  // Money that is no longer money in pays nothing back
  if (current.direction === "in" && next.direction !== "in") await dropAllocationsOf(id);

  const debtId = next.direction === "transfer" ? null : current.debtId;
  // The part a link covers stays with the same link, and is never more than the amount (then it is all of it)
  const sameLink = debtId ? debtId === current.debtId : !!settlesTransactionId && settlesTransactionId === current.settlesTransactionId;
  const linkAmountMinor = sameLink && current.linkAmountMinor != null && next.currency === current.currency ? linkPart(current.linkAmountMinor, next.amountMinor) : null;

  const { timezone } = await getSettings();
  const amountChanged = data.amountMinor !== undefined || data.currency !== undefined || data.occurredAt !== undefined;
  const [row] = await db
    .update(t)
    .set({
      accountId: next.accountId,
      categoryId,
      direction: next.direction,
      amountMinor: next.amountMinor,
      currency: next.currency,
      baseAmountMinor: amountChanged ? await toBaseMinor(next.amountMinor, next.currency, todayIn(timezone, occurredAt)) : current.baseAmountMinor,
      occurredAt,
      merchant: next.merchant?.trim() || null,
      note: next.note?.trim() || null,
      transferAccountId: next.direction === "transfer" ? next.transferAccountId : null,
      projectId: next.direction === "transfer" ? null : next.projectId,
      countsAsSavings: next.countsAsSavings,
      settlesTransactionId,
      // A transfer between your own accounts is never money borrowed or paid back
      debtId,
      linkAmountMinor,
    })
    .where(eq(t.id, id))
    .returning();
  await recordChange({ transactionId: id, action: "update", source: by, before: current, after: row! });
  await syncAtmFee(row!, data.atmFee, by);
  if (data.notDuplicateOf?.length) await dismissDuplicates(id, data.notDuplicateOf);
  if (data.collectionId) {
    await linkCollectionPayment(data.collectionId, row!);
    return getTransaction(row!.id);
  }
  return (await withSettlements([row!]))[0]!;
}

/**
 * Delete a transaction. Its history keeps the row, and what pointed at it (incomes that settled it, its bank
 * message, a subscription or project payment), so it can be restored with Undo.
 */
export async function deleteTransaction(id: string, by: ChangeSource = "system", opts: { undoOf?: string } = {}): Promise<void> {
  const db = await getDb();
  const [current] = await db.select().from(t).where(eq(t.id, id));
  if (!current) throw notFound("Transaction");
  const settledBy = current.direction === "out" ? await unlinkSettlements(id) : [];
  // Its fees go with it (and come back with it on Restore)
  const fees = await db.select({ id: t.id }).from(t).where(eq(t.feeForTransactionId, id));
  for (const f of fees) await deleteTransaction(f.id, by);
  const [sms, payments, collections] = await Promise.all([
    db.select({ id: schema.smsMessages.id }).from(schema.smsMessages).where(eq(schema.smsMessages.transactionId, id)),
    db.select({ id: schema.subscriptionPayments.id }).from(schema.subscriptionPayments).where(eq(schema.subscriptionPayments.transactionId, id)),
    db.select({ id: schema.collections.id }).from(schema.collections).where(eq(schema.collections.transactionId, id)),
  ]);
  const deleted = await db.delete(t).where(eq(t.id, id)).returning({ id: t.id });
  if (!deleted.length) throw notFound("Transaction");
  const allocations = await takeAllocations(id);
  const ids = (rows: { id: string }[]) => (rows.length ? rows.map((r) => r.id) : undefined);
  await recordChange({
    transactionId: id,
    action: "delete",
    source: by,
    before: current,
    after: null,
    undoOf: opts.undoOf,
    links: { settledBy: settledBy.length ? settledBy : undefined, feeIds: ids(fees), smsMessageIds: ids(sms), subscriptionPaymentIds: ids(payments), collectionIds: ids(collections), allocations: allocations.length ? allocations : undefined },
  });
}

/**
 * Keep a cash withdrawal's "another bank's ATM" fee in step with it: a 5 EGP Bank fees expense on the same
 * account, at the same time. `want` true adds it, false removes it, undefined keeps it as it is. A withdrawal
 * that stops being one (another type, account, or currency) loses its fee.
 */
async function syncAtmFee(parent: Row, want: boolean | undefined, by: ChangeSource): Promise<void> {
  const db = await getDb();
  const [fee] = await db.select().from(t).where(eq(t.feeForTransactionId, parent.id)).limit(1);
  if (want === undefined && !fee) return;
  let eligible = false;
  if (parent.direction === "transfer" && parent.transferAccountId && parent.currency === ATM_FEE_CURRENCY) {
    const accs = await db.select({ id: schema.accounts.id, kind: schema.accounts.kind }).from(schema.accounts).where(inArray(schema.accounts.id, [parent.accountId, parent.transferAccountId]));
    const kind = new Map(accs.map((a) => [a.id, a]));
    eligible = canHaveAtmFee(parent.direction, parent.currency, kind.get(parent.accountId), kind.get(parent.transferAccountId));
    // Cash someone gave you for an InstaPay transfer: no ATM was used, so no ATM fee
    if (eligible && parent.smsMessageId) eligible = !(await instapaySentMessages([parent.smsMessageId])).has(parent.smsMessageId);
  }
  const keep = eligible && (want ?? !!fee);
  if (!keep) {
    if (fee) await deleteTransaction(fee.id, by);
    return;
  }
  if (!fee) {
    await createTransaction(
      {
        accountId: parent.accountId,
        direction: "out",
        amountMinor: OTHER_BANK_ATM_FEE_MINOR,
        currency: ATM_FEE_CURRENCY,
        categoryId: await bankFeesCategoryId(),
        merchant: ATM_FEE_MERCHANT,
        note: atmFeeNote(atmFromNote(parent.note)),
        occurredAt: parent.occurredAt.toISOString(),
      },
      parent.source,
      { smsMessageId: parent.smsMessageId ?? undefined, by, feeForTransactionId: parent.id },
    );
    return;
  }
  // Same account and time as the withdrawal
  if (fee.accountId !== parent.accountId || fee.occurredAt.getTime() !== parent.occurredAt.getTime()) {
    await updateTransaction(fee.id, { accountId: parent.accountId, occurredAt: parent.occurredAt.toISOString() }, by);
  }
}

/** Add (true) or remove (false) a withdrawal's other-bank ATM fee. */
export async function setAtmFee(transactionId: string, want: boolean, by: ChangeSource = "system"): Promise<void> {
  const db = await getDb();
  const [row] = await db.select().from(t).where(eq(t.id, transactionId));
  if (!row) throw notFound("Transaction");
  await syncAtmFee(row, want, by);
}

/** Undo one change from a transaction's history (see history.ts). */
export function undoTransactionChange(changeId: string, by: ChangeSource): Promise<UndoResult> {
  return undoChange(changeId, by, { remove: deleteTransaction, toApi: async (r) => (await withSettlements([r]))[0]! });
}

/** "Log cash expense" Shortcut: dictated amount ("65", "1,250.50") and note, to the cash account. */
export async function createQuickExpense(input: QuickExpenseInput): Promise<Transaction> {
  const data = S.quickExpenseInput.parse(input);
  const amountMinor = typeof data.amount === "number" ? Math.round(data.amount * 100) : parseAmountToMinor(data.amount);
  if (!amountMinor || amountMinor <= 0) throw badRequest(`Could not read the amount "${data.amount}"`);
  return createTransaction(
    { accountId: data.accountId ?? (await defaultCashAccountId()), direction: "out", amountMinor, note: data.note ?? null },
    "shortcut",
  );
}

// ---------- CSV export ----------
function csvCell(v: unknown): string {
  if (typeof v === "number") return String(v); // numbers are never formulas
  const s = v == null ? "" : String(v);
  // Quote, and stop spreadsheet formula injection for cells starting with = + - @
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function exportTransactionsCsv(query: Omit<TransactionQuery, "cursor" | "limit">): Promise<string> {
  const db = await getDb();
  const { timezone } = await getSettings();
  const where = await filters(S.transactionQuery.parse(query));
  const a = schema.accounts;
  const c = schema.categories;
  const rows = await db
    .select({
      date: sql<string>`to_char(${t.occurredAt} at time zone ${timezone}, 'YYYY-MM-DD HH24:MI')`,
      direction: t.direction,
      amountMinor: t.amountMinor,
      currency: t.currency,
      baseAmountMinor: t.baseAmountMinor,
      merchant: t.merchant,
      category: c.name,
      account: a.name,
      note: t.note,
      source: t.source,
    })
    .from(t)
    .leftJoin(a, eq(a.id, t.accountId))
    .leftJoin(c, eq(c.id, t.categoryId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(t.occurredAt));
  const header = ["Date", "Type", "Amount", "Currency", "Amount (EGP)", "Merchant", "Category", "Account", "Note", "Source"];
  const lines = rows.map((r) => {
    const sign = r.direction === "out" ? -1 : 1;
    return [r.date, r.direction, (sign * r.amountMinor) / 100, r.currency, (sign * r.baseAmountMinor) / 100, r.merchant, r.category, r.account, r.note, r.source]
      .map(csvCell)
      .join(",");
  });
  return "﻿" + [header.join(","), ...lines].join("\r\n") + "\r\n";
}
