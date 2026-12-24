import "server-only";
import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import {
  ADJUSTMENT_MERCHANT,
  adjustmentNote,
  formatMoney,
  reconcileCauses,
  schemas as S,
  type ChangeSource,
  type ReconcileCheck,
  type ReconcileCheckInput,
  type ReconcileInput,
  type ReconcileResult,
  type Transaction,
  type TransactionChange,
} from "@life/domain";
import { getDb, schema } from "@/db";
import { getAccount } from "./accounts";
import { createTransaction, withSettlements } from "./transactions";
import { listPossibleDuplicates } from "./duplicates";
import { listTransactionHistory } from "./history";

/**
 * Cash check: you count the money you have in an account, the app shows the difference from its balance,
 * the likely causes (rules in @life/domain reconcile.ts), and can record a balance adjustment.
 *
 * An adjustment is a transaction marked is_adjustment, labelled "Balance adjustment", on that account, dated now.
 * It moves the balance only: it is never income, spending or saved, never a duplicate, and can't be settled.
 * It has history like any transaction, so it can be undone.
 */

/** How far back to look for causes. */
export const RECONCILE_DAYS = 30;

const t = schema.transactions;
const h = schema.transactionChanges;

export async function checkReconcile(accountId: string, input: ReconcileCheckInput): Promise<ReconcileCheck> {
  const { countedMinor } = S.reconcileCheckInput.parse(input);
  const account = await getAccount(accountId);
  const differenceMinor = account.balanceMinor - countedMinor;
  const base = { accountId, currency: account.currency, balanceMinor: account.balanceMinor, countedMinor, differenceMinor, days: RECONCILE_DAYS };
  if (!differenceMinor) return { ...base, causes: [] };

  const db = await getDb();
  const since = new Date(Date.now() - RECONCILE_DAYS * 24 * 60 * 60 * 1000);
  const touches = or(eq(t.accountId, accountId), eq(t.transferAccountId, accountId))!;
  const [rows, pairs, changeRows] = await Promise.all([
    db.select().from(t).where(and(touches, gte(t.occurredAt, since))).orderBy(desc(t.occurredAt)).limit(500),
    listPossibleDuplicates({ days: RECONCILE_DAYS }),
    // Changes that touched this account, before or after
    db
      .select({ id: h.id, transactionId: h.transactionId })
      .from(h)
      .where(
        and(
          gte(h.changedAt, since),
          sql`(${h.before} ->> 'accountId' = ${accountId} or ${h.before} ->> 'transferAccountId' = ${accountId}
            or ${h.after} ->> 'accountId' = ${accountId} or ${h.after} ->> 'transferAccountId' = ${accountId})`,
        ),
      )
      .orderBy(desc(h.seq))
      .limit(200),
  ]);

  // canUndo comes from each transaction's history (it compares the change with the transaction as it is now)
  const changeIds = new Set(changeRows.map((c) => c.id));
  const histories = await Promise.all([...new Set(changeRows.map((c) => c.transactionId))].map((id) => listTransactionHistory(id)));
  const changes = histories.flat().filter((c) => changeIds.has(c.id));

  const txs = await withSettlements(rows);
  const causes = reconcileCauses({
    accountId,
    currency: account.currency,
    differenceMinor,
    transactions: txs,
    duplicatePairs: pairs.map((p) => [p.a, p.b]),
    changes,
  });

  // Every transaction a cause names, as it is now (a deleted one comes from its change)
  const byId = new Map<string, Transaction>([...txs, ...pairs.flatMap((p) => [p.a, p.b])].map((x) => [x.id, x]));
  const missing = causes.flatMap((c) => [c.transactionId, c.otherTransactionId]).filter((id): id is string => !!id && !byId.has(id));
  if (missing.length) for (const x of await withSettlements(await db.select().from(t).where(inArray(t.id, missing)))) byId.set(x.id, x);
  const changeById = new Map<string, TransactionChange>(changes.map((c) => [c.id, c]));

  return {
    ...base,
    causes: causes
      .map((c) => {
        const change = c.changeId ? (changeById.get(c.changeId) ?? null) : null;
        const transaction = byId.get(c.transactionId) ?? (change ? fromSnapshot(c.transactionId, change) : undefined);
        if (!transaction) return null;
        return {
          kind: c.kind,
          transaction,
          other: c.otherTransactionId ? (byId.get(c.otherTransactionId) ?? null) : null,
          change,
          closesMinor: c.closesMinor,
          exact: c.exact,
        };
      })
      .filter((c): c is NonNullable<typeof c> => !!c),
  };
}

/** A deleted transaction, as its delete left it, for showing next to "Undo". */
function fromSnapshot(id: string, c: TransactionChange): Transaction | undefined {
  const s = c.after ?? c.before;
  if (!s) return undefined;
  return {
    id,
    accountId: s.accountId,
    categoryId: s.categoryId,
    direction: s.direction,
    amountMinor: s.amountMinor,
    currency: s.currency as Transaction["currency"],
    baseAmountMinor: s.baseAmountMinor,
    occurredAt: s.occurredAt,
    merchant: s.merchant,
    note: s.note,
    source: s.source,
    transferAccountId: s.transferAccountId,
    smsMessageId: s.smsMessageId,
    projectId: s.projectId,
    countsAsSavings: s.countsAsSavings,
    settlesTransactionId: s.settlesTransactionId,
    settles: null,
    paidBackMinor: 0,
    feeForTransactionId: s.feeForTransactionId ?? null,
    atmFee: null,
    isAdjustment: s.isAdjustment ?? false,
  };
}

/**
 * Record a balance adjustment so the account's balance equals what you counted. The difference is taken
 * from the balance at this moment, so a change made since the check is accounted for.
 */
export async function recordReconcile(accountId: string, input: ReconcileInput, by: ChangeSource): Promise<ReconcileResult> {
  const data = S.reconcileInput.parse(input);
  const account = await getAccount(accountId);
  const gap = account.balanceMinor - data.countedMinor;
  if (!gap) return { transaction: null, balanceMinor: account.balanceMinor };
  const m = (minor: number) => formatMoney(minor, account.currency);
  const auto = adjustmentNote(m(data.countedMinor), m(account.balanceMinor));
  const transaction = await createTransaction(
    {
      accountId,
      direction: gap > 0 ? "out" : "in",
      amountMinor: Math.abs(gap),
      merchant: ADJUSTMENT_MERCHANT,
      note: data.note?.trim() ? `${data.note.trim()} (${auto})` : auto,
    },
    "manual",
    { by, adjustment: true },
  );
  return { transaction, balanceMinor: data.countedMinor };
}
