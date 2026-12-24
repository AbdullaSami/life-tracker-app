import "server-only";
import { and, desc, eq, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { schemas as S, parseAmountToMinor, todayIn, type List, type Transaction, type TransactionInput, type TransactionPatch, type TransactionQuery, type QuickExpenseInput } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { defaultCashAccountId } from "./accounts";
import { toBaseMinor } from "./rates";
import { linkCollectionPayment } from "@/lib/collections";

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
});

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
  return { items: page.map(toApiTransaction), nextCursor: rows.length > q.limit ? encodeCursor(page[page.length - 1]!) : null };
}

export async function getTransaction(id: string): Promise<Transaction> {
  const db = await getDb();
  const [row] = await db.select().from(t).where(eq(t.id, id));
  if (!row) throw notFound("Transaction");
  return toApiTransaction(row);
}

async function accountCurrency(accountId: string): Promise<string> {
  const db = await getDb();
  const [a] = await db.select({ currency: schema.accounts.currency }).from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!a) throw badRequest("Account not found");
  return a.currency;
}

export async function createTransaction(input: TransactionInput, source: Row["source"] = "manual", opts: { smsMessageId?: string } = {}): Promise<Transaction> {
  const data = S.transactionInput.parse(input);
  if (data.direction === "transfer" && data.transferAccountId === data.accountId) throw badRequest("Pick two different accounts for a transfer");
  const occurredAt = data.occurredAt ? new Date(data.occurredAt) : new Date();
  const currency = data.currency ?? (await accountCurrency(data.accountId));
  const { timezone } = await getSettings();
  const db = await getDb();
  const [row] = await db
    .insert(t)
    .values({
      accountId: data.accountId,
      categoryId: data.direction === "transfer" ? null : (data.categoryId ?? null),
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
      countsAsSavings: data.countsAsSavings ?? true,
    })
    .returning();
  if (data.collectionId) await linkCollectionPayment(data.collectionId, row!);
  return toApiTransaction(row!);
}

export async function updateTransaction(id: string, patch: TransactionPatch): Promise<Transaction> {
  const data = S.transactionPatch.parse(patch);
  const db = await getDb();
  const [current] = await db.select().from(t).where(eq(t.id, id));
  if (!current) throw notFound("Transaction");

  const next = { ...current, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) } as Row & { occurredAt: Date | string };
  const occurredAt = data.occurredAt ? new Date(data.occurredAt) : current.occurredAt;
  if (next.direction === "transfer" && !next.transferAccountId) throw badRequest("A transfer needs the account it goes to");
  if (next.direction === "transfer" && next.transferAccountId === next.accountId) throw badRequest("Pick two different accounts for a transfer");

  const { timezone } = await getSettings();
  const amountChanged = data.amountMinor !== undefined || data.currency !== undefined || data.occurredAt !== undefined;
  const [row] = await db
    .update(t)
    .set({
      accountId: next.accountId,
      categoryId: next.direction === "transfer" ? null : next.categoryId,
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
    })
    .where(eq(t.id, id))
    .returning();
  if (data.collectionId) await linkCollectionPayment(data.collectionId, row!);
  return toApiTransaction(row!);
}

export async function deleteTransaction(id: string): Promise<void> {
  const db = await getDb();
  const deleted = await db.delete(t).where(eq(t.id, id)).returning({ id: t.id });
  if (!deleted.length) throw notFound("Transaction");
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
