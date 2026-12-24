import "server-only";
import { and, asc, eq, or, sql } from "drizzle-orm";
import { schemas as S, type StatementQuery } from "@life/domain";
import { getDb, schema } from "@/db";
import { notFound } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { buildStatement, type Statement, type StatementAccount, type StatementTransaction } from "./build";

/** Load the accounts and transactions a statement needs, up to the end of its last day, and work it out. */
export async function accountStatement(query: StatementQuery, now = new Date()): Promise<Statement> {
  const q = S.statementQuery.parse(query);
  const db = await getDb();
  const { timezone } = await getSettings();
  const a = schema.accounts;
  const t = schema.transactions;
  const c = schema.categories;

  const accountRows = await db
    .select({
      id: a.id,
      name: a.name,
      kind: a.kind,
      currency: a.currency,
      bank: schema.banks.name,
      last4: a.last4,
      openingBalanceMinor: a.openingBalanceMinor,
      archived: a.archived,
    })
    .from(a)
    .leftJoin(schema.banks, eq(schema.banks.id, a.bankId))
    .where(q.accountId ? eq(a.id, q.accountId) : undefined)
    .orderBy(asc(a.archived), asc(a.createdAt));
  if (q.accountId && accountRows.length === 0) throw notFound("Account");

  // The other side of a transfer needs its name even when only one account is asked for.
  const names = q.accountId ? await db.select({ id: a.id, name: a.name }).from(a) : accountRows;
  const accounts: StatementAccount[] = accountRows;

  const upTo = sql`(${t.occurredAt} at time zone ${timezone})::date <= ${q.to}::date`;
  const rows = await db
    .select({
      id: t.id,
      accountId: t.accountId,
      transferAccountId: t.transferAccountId,
      direction: t.direction,
      amountMinor: t.amountMinor,
      occurredAt: t.occurredAt,
      merchant: t.merchant,
      note: t.note,
      category: c.name,
    })
    .from(t)
    .leftJoin(c, eq(c.id, t.categoryId))
    .where(q.accountId ? and(upTo, or(eq(t.accountId, q.accountId), eq(t.transferAccountId, q.accountId))) : upTo);
  const transactions: StatementTransaction[] = rows;

  const accountNames = new Map(names.map((n) => [n.id, n.name]));
  return buildStatement({ accounts, transactions, from: q.from, to: q.to, timezone, accountId: q.accountId, accountNames, now });
}
