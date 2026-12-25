import type { OwedClosure, OwedStatus } from "./enums";
import { formatDayMonth, todayIn } from "./dates";
import { formatMoney } from "./money";

/** What an expense shows as, in the picker and next to the income that settles it. */
export interface ExpenseLike {
  merchant: string | null;
  note: string | null;
  amountMinor: number;
  currency: string;
  occurredAt: string;
}

/** "Dinner with Omar · 1,200 EGP · 3 Sep" */
export function expenseLabel(e: ExpenseLike, timezone?: string): string {
  const title = e.merchant || e.note || "Expense";
  return `${title} · ${formatMoney(e.amountMinor, e.currency)} · ${formatDayMonth(todayIn(timezone, new Date(e.occurredAt)))}`;
}

/** How much of an expense came back: null when nothing did, "Paid back" when all of it did, else "Paid back 500 of 1,200". */
export function paidBackText(e: { amountMinor: number; currency: string; paidBackMinor: number }): string | null {
  const paid = e.paidBackMinor || 0; // a transaction cached on the phone before this field existed has none
  if (paid <= 0) return null;
  if (paid >= e.amountMinor) return "Paid back";
  const f = (m: number) => formatMoney(m, e.currency, { currency: false });
  return `Paid back ${f(paid)} of ${f(e.amountMinor)}`;
}

/**
 * Where money owed to you stands. Not marked (owedMinor null): no status. Closed by hand wins; otherwise it is
 * paid once what came back covers what is owed, else open with the rest still owed.
 */
export function owedState(o: { owedMinor: number | null; paidBackMinor: number; closed: OwedClosure | null }): { status: OwedStatus | null; remainingMinor: number } {
  if (o.owedMinor == null) return { status: null, remainingMinor: 0 };
  if (o.closed) return { status: o.closed, remainingMinor: 0 };
  const rest = Math.max(0, o.owedMinor - Math.max(0, o.paidBackMinor));
  return rest === 0 ? { status: "paid", remainingMinor: 0 } : { status: "open", remainingMinor: rest };
}

export const owedStatusLabel: Record<OwedStatus, string> = {
  open: "Still owed",
  paid: "Paid back",
  settled: "Settled",
  forgiven: "Forgiven",
};

/** "Paid back 425 of 637.50 · 212.50 left", "Paid back", "Forgiven (212.50 was left)"... */
export function owedText(o: { owedMinor: number | null; paidBackMinor: number; remainingMinor: number; status: OwedStatus | null; currency: string }): string {
  const f = (m: number) => formatMoney(m, o.currency, { currency: false });
  if (o.owedMinor == null || !o.status) return o.paidBackMinor > 0 ? `${f(o.paidBackMinor)} came back · how much is owed not set` : "Not marked";
  const paid = Math.min(o.paidBackMinor, o.owedMinor);
  if (o.status === "open") return paid > 0 ? `Paid back ${f(paid)} of ${f(o.owedMinor)} · ${f(o.remainingMinor)} left` : `${f(o.owedMinor)} owed`;
  if (o.status === "paid") return `Paid back ${f(o.owedMinor)}`;
  const left = o.owedMinor - paid;
  return left > 0 && paid > 0 ? `${owedStatusLabel[o.status]} · ${f(paid)} of ${f(o.owedMinor)} came back` : `${owedStatusLabel[o.status]} · ${f(o.owedMinor)}`;
}

/**
 * What still came back short of what is owed, ignoring a settled or forgiven mark: the default amount when you
 * record money someone gave back. 0 when not marked or already covered.
 */
export function owedShortMinor(o: { owedMinor: number | null; paidBackMinor: number }): number {
  if (o.owedMinor == null) return 0;
  return Math.max(0, o.owedMinor - Math.max(0, o.paidBackMinor || 0));
}
