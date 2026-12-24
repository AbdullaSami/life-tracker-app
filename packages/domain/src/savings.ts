/**
 * Savings goal projection: when the goal is reached at the monthly amount, and what monthly
 * amount reaches it by the target date.
 *   "Reached by Aug 2027 at 2,000 EGP a month"
 *   "Reached by Mar 2028; 3,000 a month gets you there by Jun 2027"
 */
import { addMonths, formatShortMonth, monthStart, type IsoDate } from "./dates";
import { formatMoney } from "./money";

export interface GoalInput {
  targetMinor: number;
  savedMinor: number;
  monthlyMinor: number;
  targetDate?: IsoDate | null;
}

export interface GoalProjection {
  remainingMinor: number;
  progressPercent: number;
  /** Month (first day) the goal is reached at the monthly amount; null when monthly is 0. */
  expectedFinishOn: IsoDate | null;
  /** Monthly amount that reaches the goal by targetDate; null without a target date or when already on track. */
  neededMonthlyMinor: number | null;
  reached: boolean;
}

/** Whole months from `from` to `to` (by calendar month), at least 1. */
export function monthsUntil(from: IsoDate, to: IsoDate): number {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return Math.max(1, (ty - fy) * 12 + (tm - fm));
}

export function projectGoal(goal: GoalInput, today: IsoDate): GoalProjection {
  const remaining = Math.max(0, goal.targetMinor - goal.savedMinor);
  const progress = goal.targetMinor > 0 ? Math.min(100, Math.round((goal.savedMinor / goal.targetMinor) * 100)) : 0;
  if (remaining === 0) {
    return { remainingMinor: 0, progressPercent: 100, expectedFinishOn: monthStart(today), neededMonthlyMinor: null, reached: true };
  }

  const expectedFinishOn = goal.monthlyMinor > 0 ? monthStart(addMonths(monthStart(today), Math.ceil(remaining / goal.monthlyMinor))) : null;

  let neededMonthlyMinor: number | null = null;
  if (goal.targetDate) {
    const needed = Math.ceil(remaining / monthsUntil(today, goal.targetDate));
    const late = !expectedFinishOn || expectedFinishOn > monthStart(goal.targetDate);
    if (late) neededMonthlyMinor = roundUpTo(needed, 10_000); // nearest 100 EGP
  }

  return { remainingMinor: remaining, progressPercent: progress, expectedFinishOn, neededMonthlyMinor, reached: false };
}

function roundUpTo(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

/**
 * One line under a savings goal:
 *   "Reached by Aug 2027 at 2,000 EGP a month"
 *   "Reached by Mar 2028; 3,000 a month gets you there by Jun 2027"
 */
export function describeGoal(g: {
  progressPercent: number;
  expectedFinishOn: IsoDate | null;
  neededMonthlyMinor: number | null;
  targetDate: IsoDate | null;
  monthlyMinor: number;
  currency: string;
}): string {
  if (g.progressPercent >= 100) return "Reached";
  if (!g.expectedFinishOn) return g.targetDate ? `Set a monthly amount to reach it by ${formatShortMonth(g.targetDate)}` : "Set a monthly amount to see when you reach it";
  if (g.neededMonthlyMinor && g.targetDate) {
    return `Reached by ${formatShortMonth(g.expectedFinishOn)}; ${formatMoney(g.neededMonthlyMinor, g.currency, { currency: false })} a month gets you there by ${formatShortMonth(g.targetDate)}`;
  }
  return `Reached by ${formatShortMonth(g.expectedFinishOn)} at ${formatMoney(g.monthlyMinor, g.currency)} a month`;
}

/**
 * Which way a transaction moves money for "Saved": "in" when it lands in a savings account, "out" when it
 * leaves one, null when it does neither (including a transfer between two savings accounts).
 * Forms show the "counts as savings" switch only when this is not null.
 */
export function savingsDirection(
  direction: "in" | "out" | "transfer",
  from: { isSavings: boolean } | undefined,
  to?: { isSavings: boolean },
): "in" | "out" | null {
  if (direction === "in") return from?.isSavings ? "in" : null;
  if (direction === "out") return from?.isSavings ? "out" : null;
  if (!from || !to || from.isSavings === to.isSavings) return null;
  return to.isSavings ? "in" : "out";
}

/**
 * One movement of money that touches a savings account, oldest first, in the base currency.
 * `from` is the savings account it leaves, `to` the savings account it lands in (either or both).
 */
export interface SavingsMovement {
  /** Local calendar date, "2026-12-24" */
  day: string;
  from?: string;
  to?: string;
  amountMinor: number;
  /** The transaction's "counts as savings" switch */
  countsAsSavings: boolean;
}

/**
 * Net saved between `fromDay` and `toDay` (inclusive local dates).
 *
 * Each savings account holds two kinds of money: what you saved (money that came in and counts as savings)
 * and everything else (its opening balance, and money marked as not savings). Money that leaves an account
 * takes its other money first, and only then comes off what you saved there. So spending an opening balance
 * never lowers Saved, and Saved over all time never drops below zero. A move between two savings accounts
 * carries both kinds across and changes nothing. `movements` must cover all history up to `toDay`, oldest first.
 */
export function netSavedBetween(openingMinor: Record<string, number>, movements: SavingsMovement[], fromDay: string, toDay: string): number {
  const pots = new Map<string, { other: number; saved: number }>();
  const pot = (id: string) => {
    let p = pots.get(id);
    if (!p) pots.set(id, (p = { other: Math.max(0, openingMinor[id] ?? 0), saved: 0 }));
    return p;
  };
  /** Money out of an account: its other money first, then (when it counts) what you saved. */
  const take = (id: string, amount: number, fromSaved: boolean) => {
    const p = pot(id);
    const other = Math.min(amount, p.other);
    p.other -= other;
    const saved = fromSaved ? Math.min(amount - other, p.saved) : 0;
    p.saved -= saved;
    return { other, saved };
  };

  let net = 0;
  for (const m of movements) {
    if (m.day > toDay) break;
    let change = 0;
    if (m.from && m.to) {
      const moved = take(m.from, m.amountMinor, true);
      const dest = pot(m.to);
      dest.other += moved.other;
      dest.saved += moved.saved;
    } else if (m.to) {
      if (m.countsAsSavings) {
        pot(m.to).saved += m.amountMinor;
        change = m.amountMinor;
      } else pot(m.to).other += m.amountMinor;
    } else if (m.from) {
      change = -take(m.from, m.amountMinor, m.countsAsSavings).saved;
    }
    if (m.day >= fromDay) net += change;
  }
  return net;
}
