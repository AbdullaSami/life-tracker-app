import type { DebtStatus, OwedClosure } from "./enums";
import { formatMoney } from "./money";

/**
 * Where a loan stands. Closed by hand wins; otherwise it is repaid once what you paid back covers what you
 * borrowed, else open with the rest still to pay.
 */
export function debtState(d: { borrowedMinor: number; repaidMinor: number; closed: OwedClosure | null }): { status: DebtStatus; remainingMinor: number } {
  if (d.closed) return { status: d.closed, remainingMinor: 0 };
  const rest = Math.max(0, d.borrowedMinor - Math.max(0, d.repaidMinor));
  return rest === 0 ? { status: "repaid", remainingMinor: 0 } : { status: "open", remainingMinor: rest };
}

/** What is still short of what you borrowed, ignoring a settled or forgiven mark: the default amount to pay back. */
export function debtShortMinor(d: { borrowedMinor: number; repaidMinor: number }): number {
  return Math.max(0, d.borrowedMinor - Math.max(0, d.repaidMinor));
}

export const debtStatusLabel: Record<DebtStatus, string> = {
  open: "Still to pay",
  repaid: "Paid back",
  settled: "Settled",
  forgiven: "Forgiven",
};

/** "Paid back 500 of 2,000 · 1,500 left", "2,000 to pay back", "Paid back 2,000", "Forgiven · 1,500 of 2,000 paid back"... */
export function debtText(d: { borrowedMinor: number; repaidMinor: number; remainingMinor: number; status: DebtStatus; currency: string }): string {
  const f = (m: number) => formatMoney(m, d.currency, { currency: false });
  const paid = Math.min(d.repaidMinor, d.borrowedMinor);
  if (d.status === "open") return paid > 0 ? `Paid back ${f(paid)} of ${f(d.borrowedMinor)} · ${f(d.remainingMinor)} left` : `${f(d.borrowedMinor)} to pay back`;
  if (d.status === "repaid") return `Paid back ${f(d.borrowedMinor)}`;
  return paid > 0 && paid < d.borrowedMinor ? `${debtStatusLabel[d.status]} · ${f(paid)} of ${f(d.borrowedMinor)} paid back` : `${debtStatusLabel[d.status]} · ${f(d.borrowedMinor)}`;
}
