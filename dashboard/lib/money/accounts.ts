import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import type { Account, AccountInput, AccountPatch } from "@life/domain";
import { schemas as S } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { encrypt, maskNumber } from "@/lib/crypto";
import { bankChip } from "@/lib/chip";

type Row = typeof schema.accounts.$inferSelect;

function toApi(r: Row, balanceDelta: number): Account {
  return {
    id: r.id,
    bankId: r.bankId,
    name: r.name,
    kind: r.kind,
    numberMasked: maskNumber(r.last4),
    last4: r.last4,
    cardLast4: r.cardLast4,
    currency: r.currency as Account["currency"],
    openingBalanceMinor: r.openingBalanceMinor,
    balanceMinor: r.openingBalanceMinor + balanceDelta,
    isSavings: r.isSavings,
    archived: r.archived,
  };
}

/**
 * Balance change per account: + money in, − money out, − transfers out, + transfers in.
 * Uses the transaction amount (in the account's own currency).
 */
async function balanceDeltas(): Promise<Map<string, number>> {
  const db = await getDb();
  const t = schema.transactions;
  const rows = await db.execute<{ account_id: string; delta: string }>(sql`
    select account_id, sum(delta)::bigint as delta from (
      select ${t.accountId} as account_id,
             case when ${t.direction} = 'in' then ${t.amountMinor} else -${t.amountMinor} end as delta
        from ${t}
      union all
      select ${t.transferAccountId}, ${t.amountMinor}
        from ${t} where ${t.direction} = 'transfer' and ${t.transferAccountId} is not null
    ) x group by account_id`);
  return new Map(rowsOf<{ account_id: string; delta: string }>(rows).map((r) => [r.account_id, Number(r.delta)]));
}

/** Neon returns { rows }, PGlite returns { rows } too; keep one place that knows. */
export function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];
}

export async function listAccounts({ includeArchived = false } = {}): Promise<Account[]> {
  const db = await getDb();
  const [rows, deltas] = await Promise.all([db.select().from(schema.accounts).orderBy(asc(schema.accounts.createdAt)), balanceDeltas()]);
  return rows.filter((r) => includeArchived || !r.archived).map((r) => toApi(r, deltas.get(r.id) ?? 0));
}

export async function getAccount(id: string): Promise<Account> {
  const all = await listAccounts({ includeArchived: true });
  const a = all.find((x) => x.id === id);
  if (!a) throw notFound("Account");
  return a;
}

export async function createAccount(input: AccountInput): Promise<Account> {
  const data = S.accountInput.parse(input);
  const db = await getDb();
  const last4 = data.last4 ?? (data.number ? data.number.replace(/\D/g, "").slice(-4) || undefined : undefined);
  const [row] = await db
    .insert(schema.accounts)
    .values({
      bankId: data.bankId ?? null,
      name: data.name,
      kind: data.kind,
      numberEncrypted: data.number ? encrypt(data.number) : null,
      last4: last4 ?? null,
      cardLast4: data.cardLast4 ?? null,
      currency: data.currency,
      openingBalanceMinor: data.openingBalanceMinor,
      isSavings: data.isSavings,
    })
    .returning();
  await logOpeningChange(row!.id, data.openingBalanceMinor);
  return toApi(row!, 0);
}

export async function updateAccount(id: string, patch: AccountPatch): Promise<Account> {
  const data = S.accountPatch.parse(patch);
  const db = await getDb();
  const { number, ...rest } = data;
  const values: Partial<typeof schema.accounts.$inferInsert> = { ...rest };
  if (number !== undefined) {
    values.numberEncrypted = number ? encrypt(number) : null;
    if (number && !data.last4) values.last4 = number.replace(/\D/g, "").slice(-4) || null;
  }
  if (Object.keys(values).length === 0) return getAccount(id);
  const [before] = await db.select({ opening: schema.accounts.openingBalanceMinor }).from(schema.accounts).where(eq(schema.accounts.id, id));
  if (!before) throw notFound("Account");
  const [row] = await db.update(schema.accounts).set(values).where(eq(schema.accounts.id, id)).returning();
  if (!row) throw notFound("Account");
  await logOpeningChange(id, row.openingBalanceMinor - before.opening);
  return getAccount(id);
}

/** Delete an account without transactions; archive it otherwise. */
export async function deleteAccount(id: string): Promise<{ archived: boolean }> {
  const db = await getDb();
  const [used] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.transactions)
    .where(sql`${schema.transactions.accountId} = ${id} or ${schema.transactions.transferAccountId} = ${id}`);
  if ((used?.n ?? 0) > 0) {
    await db.update(schema.accounts).set({ archived: true }).where(eq(schema.accounts.id, id));
    return { archived: true };
  }
  const deleted = await db.delete(schema.accounts).where(eq(schema.accounts.id, id)).returning({ id: schema.accounts.id });
  if (!deleted.length) throw notFound("Account");
  return { archived: false };
}

/** The account a quick cash expense goes to: the first active cash account. */
export async function defaultCashAccountId(): Promise<string> {
  const accounts = await listAccounts();
  const cash = accounts.find((a) => a.kind === "cash") ?? accounts[0];
  if (!cash) throw badRequest("Add an account first (Settings > Banks and accounts)");
  return cash.id;
}

export interface AccountOption {
  id: string;
  name: string;
  /** "CIB ••4417", or the account name for cash and wallets */
  label: string;
  /** Short text for the logo chip: bank name, "Cash" ... */
  chip: string;
  kind: Account["kind"];
  currency: string;
  /** Money in counts as saved, money out comes off what you saved. */
  isSavings: boolean;
  archived: boolean;
}

/** Accounts with the labels used in tables and pickers. */
export async function accountOptions(): Promise<AccountOption[]> {
  const db = await getDb();
  const [accounts, banks] = await Promise.all([listAccounts({ includeArchived: true }), db.select({ id: schema.banks.id, name: schema.banks.name, smsSenders: schema.banks.smsSenders }).from(schema.banks)]);
  // Short bank name, as the design writes it: "CIB", "NBE" (its SMS sender) for "National Bank of Egypt"
  const bankName = new Map(banks.map((b) => [b.id, bankChip(b.name, b.smsSenders)]));
  return accounts.map((a) => {
    const bank = a.bankId ? bankName.get(a.bankId) : undefined;
    return {
      id: a.id,
      name: a.name,
      label: bank && a.last4 ? `${bank} ••${a.last4}` : a.last4 ? `${a.name} ••${a.last4}` : a.name,
      chip: bank ?? (a.kind === "cash" ? "Cash" : a.name.slice(0, 4)),
      kind: a.kind,
      currency: a.currency,
      isSavings: a.isSavings,
      archived: a.archived,
    };
  });
}

/**
 * Make an account's balance equal a figure the bank reported (an SMS "available balance").
 * The balance is opening balance + transactions, so the gap is folded into the opening balance.
 */
export async function anchorBalance(accountId: string, balanceMinor: number): Promise<void> {
  const account = await getAccount(accountId);
  const gap = balanceMinor - account.balanceMinor;
  if (gap === 0) return;
  const db = await getDb();
  await db.update(schema.accounts).set({ openingBalanceMinor: account.openingBalanceMinor + gap }).where(eq(schema.accounts.id, accountId));
  await logOpeningChange(accountId, gap);
}

/** Record a change to an opening balance; for a savings account it counts as saved in that month (see moneySummary). */
async function logOpeningChange(accountId: string, deltaMinor: number): Promise<void> {
  if (!deltaMinor) return;
  const db = await getDb();
  await db.insert(schema.accountOpeningChanges).values({ accountId, deltaMinor, changedAt: new Date() });
}
