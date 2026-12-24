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
