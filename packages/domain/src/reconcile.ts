/**
 * Cash check: you count the money you actually have, and the app compares it with the account's balance.
 *
 * difference = balance in the app − what you counted.
 *  - positive: the app shows more than you have (money in that didn't happen, or recorded twice, or an expense
 *    you didn't record)
 *  - negative: the app shows less (money out that didn't happen, or income you didn't record)
 *
 * Likely causes are looked for among this account's recent transactions and recent edits. Each one says how
 * fixing it would move the balance, so only causes that move it toward what you counted are offered.
 */
import { formatMoney } from "./money";
export interface ReconcileTx {
  id: string;
  accountId: string;
  direction: "in" | "out" | "transfer";
  transferAccountId: string | null;
  amountMinor: number;
  currency: string;
  occurredAt: string;
  isAdjustment?: boolean;
}

export interface ReconcileSnapshot {
  accountId: string;
  direction: "in" | "out" | "transfer";
  transferAccountId: string | null;
  amountMinor: number;
  currency: string;
  isAdjustment?: boolean;
}

export interface ReconcileChange {
  id: string;
  transactionId: string;
  before: ReconcileSnapshot | null;
  after: ReconcileSnapshot | null;
  changedAt: string;
  canUndo: boolean;
}

/**
 * Why the gap may be there, strongest first:
 *  - recent_change: an edit or a delete moved this balance by exactly the gap; undoing it closes the gap
 *  - duplicate: two records of the same money; deleting one closes (or narrows) the gap
 *  - same_amount: one transaction of exactly the gap's size, the way the gap points (didn't happen, or recorded twice)
 *  - wrong_direction: one transaction of half the gap, recorded the wrong way (income that was an expense)
 */
export const reconcileCauseKinds = ["recent_change", "duplicate", "same_amount", "wrong_direction"] as const;
export type ReconcileCauseKind = (typeof reconcileCauseKinds)[number];

export interface ReconcileCause {
  kind: ReconcileCauseKind;
  /** The transaction to open and fix (for a duplicate: the newer of the two; for a change: the transaction it changed) */
  transactionId: string;
  /** A duplicate: the other record of the same money */
  otherTransactionId?: string;
  /** A recent change: the change to undo */
  changeId?: string;
  /** How much closer to what you counted the balance gets if this is fixed (always > 0) */
  closesMinor: number;
  /** True when fixing this alone makes the balance equal what you counted */
  exact: boolean;
}

/** How a transaction moves this account's balance: + money in, − money out, 0 when it doesn't touch it. */
export function balanceEffect(t: Pick<ReconcileSnapshot, "accountId" | "direction" | "transferAccountId" | "amountMinor">, accountId: string): number {
  let e = 0;
  if (t.accountId === accountId) e += t.direction === "in" ? t.amountMinor : -t.amountMinor;
  if (t.direction === "transfer" && t.transferAccountId === accountId) e += t.amountMinor;
  return e;
}

/** How a change (add, edit, delete) moved this account's balance. */
export function changeEffect(c: Pick<ReconcileChange, "before" | "after">, accountId: string): number {
  return (c.after ? balanceEffect(c.after, accountId) : 0) - (c.before ? balanceEffect(c.before, accountId) : 0);
}

const RANK: Record<ReconcileCauseKind, number> = { recent_change: 0, duplicate: 1, same_amount: 2, wrong_direction: 3 };
const time = (iso: string) => new Date(iso).getTime();

/**
 * Likely causes of a gap between the balance and what you counted, strongest first (up to `limit`).
 *
 * `transactions`: this account's recent transactions. `duplicatePairs`: pairs of saved transactions that look like
 * the same money (newer first). `changes`: recent changes to transactions, newest first.
 */
export function reconcileCauses(input: {
  accountId: string;
  currency: string;
  differenceMinor: number;
  transactions: ReconcileTx[];
  duplicatePairs?: [ReconcileTx, ReconcileTx][];
  changes?: ReconcileChange[];
  limit?: number;
}): ReconcileCause[] {
  const { accountId, currency, differenceMinor: diff, limit = 6 } = input;
  if (!diff) return [];
  const gap = Math.abs(diff);
  const sign = Math.sign(diff);
  const causes: (ReconcileCause & { at: number })[] = [];
  const seen = new Set<string>();
  const add = (c: ReconcileCause, at: number) => {
    const key = `${c.kind}:${c.changeId ?? c.transactionId}:${c.otherTransactionId ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    causes.push({ ...c, at });
  };

  // Undoing a change moves the balance by −effect: it helps when the change pushed the balance the gap's way.
  for (const c of input.changes ?? []) {
    // Adds (and restores) are offered as the transaction itself: deleting it is the fix, and a duplicate pair says more
    if (!c.canUndo || !c.before) continue;
    const snap = c.after ?? c.before;
    if (!snap || snap.currency !== currency || c.after?.isAdjustment || (!c.after && c.before?.isAdjustment)) continue;
    const e = changeEffect(c, accountId);
    if (e && e === diff) add({ kind: "recent_change", transactionId: c.transactionId, changeId: c.id, closesMinor: gap, exact: true }, time(c.changedAt));
  }

  // Deleting one of two records of the same money moves the balance by −effect of the one deleted.
  for (const [a, b] of input.duplicatePairs ?? []) {
    if (a.currency !== currency || a.isAdjustment || b.isAdjustment) continue;
    const e = balanceEffect(a, accountId);
    if (!e || Math.sign(e) !== sign || Math.abs(e) > gap) continue;
    add({ kind: "duplicate", transactionId: a.id, otherTransactionId: b.id, closesMinor: Math.abs(e), exact: Math.abs(e) === gap }, time(a.occurredAt));
  }

  for (const t of input.transactions) {
    if (t.currency !== currency || t.isAdjustment) continue;
    const e = balanceEffect(t, accountId);
    if (!e || Math.sign(e) !== sign) continue;
    // It didn't happen (or was recorded twice): deleting it moves the balance by −e
    if (Math.abs(e) === gap) add({ kind: "same_amount", transactionId: t.id, closesMinor: gap, exact: true }, time(t.occurredAt));
    // Recorded the wrong way: flipping it moves the balance by −2e
    else if (2 * Math.abs(e) === gap) add({ kind: "wrong_direction", transactionId: t.id, closesMinor: gap, exact: true }, time(t.occurredAt));
  }

  // A transaction already offered as part of a duplicate pair is not offered again on its own
  const inPairs = new Set(causes.filter((c) => c.kind === "duplicate").flatMap((c) => [c.transactionId, c.otherTransactionId!]));
  return causes
    .filter((c) => c.kind !== "same_amount" || !inPairs.has(c.transactionId))
    .sort((x, y) => Number(y.exact) - Number(x.exact) || RANK[x.kind] - RANK[y.kind] || y.at - x.at)
    .slice(0, limit)
    .map(({ at: _at, ...c }) => c);
}

/** Note on an adjustment: "Counted 1,019 EGP; the app showed 2,519 EGP". */
export function adjustmentNote(countedText: string, balanceText: string): string {
  return `Counted ${countedText}; the app showed ${balanceText}`;
}

export const ADJUSTMENT_MERCHANT = "Balance adjustment";

/** The result of a cash check in one line: "The app shows 1,500 EGP more than you have." */
export function reconcileHeadline(differenceMinor: number, currency: string): string {
  if (!differenceMinor) return "It matches. Nothing to fix.";
  const m = formatMoney(Math.abs(differenceMinor), currency);
  return differenceMinor > 0 ? `The app shows ${m} more than you have.` : `The app shows ${m} less than you have.`;
}

/** Why a cause may explain the gap, and what fixing it means. */
export function reconcileCauseText(
  c: { kind: ReconcileCauseKind; exact: boolean; closesMinor: number; transaction: { direction: "in" | "out" | "transfer" } },
  differenceMinor: number,
  currency: string,
): string {
  switch (c.kind) {
    case "recent_change":
      return "A recent change moved the balance by exactly the difference. Undo it if it was a mistake.";
    case "duplicate":
      return c.exact
        ? "Looks like the same money recorded twice. Deleting one makes the balance match."
        : `Looks like the same money recorded twice. Deleting one closes ${formatMoney(c.closesMinor, currency)} of the difference.`;
    case "same_amount":
      return differenceMinor > 0
        ? "Money in of exactly the difference. If it didn't happen, or is recorded twice, delete it."
        : "Money out of exactly the difference. If it didn't happen, or is recorded twice, delete it.";
    case "wrong_direction":
      if (c.transaction.direction === "transfer") return "Half the difference. If this transfer went the other way, swap its accounts.";
      return c.transaction.direction === "in"
        ? "Half the difference, recorded as money in. If it was money out, change its type to Expense."
        : "Half the difference, recorded as money out. If it was money in, change its type to Income.";
  }
}

/** When no cause was found. */
export function reconcileNoCauseText(differenceMinor: number): string {
  return differenceMinor > 0
    ? "Nothing recent explains it. Maybe an expense you didn't record: add it, or record an adjustment."
    : "Nothing recent explains it. Maybe money you got and didn't record: add it, or record an adjustment.";
}

/** What an adjustment will do: "Take 1,500 EGP off the balance". */
export function adjustmentLabel(differenceMinor: number, currency: string): string {
  const m = formatMoney(Math.abs(differenceMinor), currency);
  return differenceMinor > 0 ? `Take ${m} off the balance` : `Add ${m} to the balance`;
}
