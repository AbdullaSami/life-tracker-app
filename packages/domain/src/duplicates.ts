/**
 * Likely duplicates: two records of the same money. The usual case is a bank message and a hand-entered
 * transaction for the same ATM withdrawal (a transfer bank -> Cash, and an income into Cash).
 *
 * Every transaction moves money on one or two accounts ("legs"): an expense takes it out of its account,
 * an income puts it in, a transfer takes it out of one and puts it in the other. Two transactions look like
 * the same money when they share a leg (same account, same way) with the same amount and currency, within
 * DUPLICATE_WINDOW_HOURS of each other. Income, expense and transfer can match each other this way.
 */

export const DUPLICATE_WINDOW_HOURS = 24;
const WINDOW_MS = DUPLICATE_WINDOW_HOURS * 60 * 60 * 1000;

export interface DuplicateLike {
  id?: string;
  accountId: string;
  direction: "in" | "out" | "transfer";
  transferAccountId?: string | null;
  amountMinor: number;
  currency: string;
  occurredAt: string | Date;
  smsMessageId?: string | null;
  settlesTransactionId?: string | null;
  feeForTransactionId?: string | null;
  /** A balance adjustment from a cash check: never a duplicate */
  isAdjustment?: boolean;
}

/** "acc:+1" for money in, "acc:-1" for money out. */
export function moneyLegs(t: Pick<DuplicateLike, "accountId" | "direction" | "transferAccountId">): string[] {
  if (t.direction === "in") return [`${t.accountId}:+`];
  if (t.direction === "out") return [`${t.accountId}:-`];
  return t.transferAccountId ? [`${t.accountId}:-`, `${t.transferAccountId}:+`] : [`${t.accountId}:-`];
}

const time = (v: string | Date) => (typeof v === "string" ? new Date(v) : v).getTime();

/** True when a and b look like two records of the same money. */
export function isLikelyDuplicate(a: DuplicateLike, b: DuplicateLike): boolean {
  if (a.id && b.id && a.id === b.id) return false;
  if (a.isAdjustment || b.isAdjustment) return false;
  if (a.amountMinor !== b.amountMinor || a.currency !== b.currency) return false;
  if (Math.abs(time(a.occurredAt) - time(b.occurredAt)) > WINDOW_MS) return false;
  // A pay-back and the expense it settles are linked on purpose
  if ((a.id && b.settlesTransactionId === a.id) || (b.id && a.settlesTransactionId === b.id)) return false;
  // A fee recorded with a withdrawal, and two such fees (each belongs to its own withdrawal)
  if ((a.id && b.feeForTransactionId === a.id) || (b.id && a.feeForTransactionId === b.id)) return false;
  if (a.feeForTransactionId && b.feeForTransactionId) return false;
  const legs = new Set(moneyLegs(a));
  return moneyLegs(b).some((l) => legs.has(l));
}

/**
 * Pairs worth flagging among saved transactions: likely duplicates, except two transactions that each came from
 * their own bank message (the bank sent two messages, so it was two payments) and pairs you said are fine.
 */
export function findDuplicatePairs<T extends DuplicateLike & { id: string }>(rows: T[], dismissed: Set<string> = new Set()): [T, T][] {
  const sorted = [...rows].sort((x, y) => time(y.occurredAt) - time(x.occurredAt) || (x.id < y.id ? 1 : -1));
  const pairs: [T, T][] = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      if (time(a.occurredAt) - time(b.occurredAt) > WINDOW_MS) break;
      if (a.smsMessageId && b.smsMessageId && a.smsMessageId !== b.smsMessageId) continue;
      if (dismissed.has(pairKey(a.id, b.id))) continue;
      if (isLikelyDuplicate(a, b)) pairs.push([a, b]);
    }
  }
  return pairs;
}

/** Order-free key for a pair of transaction ids. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
