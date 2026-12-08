/**
 * "Safe to spend today" and the month strip.
 *
 * spendable  = expected income − fixed bills due this month − savings goal amounts
 *              (or an explicit monthly spending budget, when one is set)
 * remaining  = spendable − variable spending before today
 * allowance  = floor(remaining / days left in the month, today included)
 *
 * Each past day is "under" when that day's spending was within the allowance the day started with,
 * otherwise "over". Today is outlined; later days are empty.
 *
 * Fixed bills, savings transfers and transfers between your own accounts are not variable spending:
 * the caller passes only variable spending in `dailySpend`.
 */
import { monthDays, daysInMonth } from "./dates";
import type { IsoDate } from "./dates";

export type DayState = "under" | "over" | "today" | "future";

export interface StripDay {
  date: IsoDate;
  state: DayState;
  /** Allowance that day started with. */
  allowanceMinor: number;
  spentMinor: number;
}

export interface SpendablePlan {
  expectedIncomeMinor: number;
  fixedBillsMinor: number;
  savingsMinor: number;
  /** Overrides the income-based figure when set. */
  spendingBudgetMinor?: number | null;
}

export function spendableForMonth(plan: SpendablePlan): number {
  if (plan.spendingBudgetMinor != null) return Math.max(0, plan.spendingBudgetMinor);
  return Math.max(0, plan.expectedIncomeMinor - plan.fixedBillsMinor - plan.savingsMinor);
}

export interface AllowanceInput {
  today: IsoDate;
  spendableMinor: number;
  /** Variable spending per day this month, positive minor units. Missing days count as 0. */
  dailySpend: Record<IsoDate, number>;
}

export interface AllowanceResult {
  today: IsoDate;
  spendableMinor: number;
  /** Variable spending this month before today. */
  spentBeforeTodayMinor: number;
  spentTodayMinor: number;
  /** spendable − spending before today; can be negative. */
  remainingMinor: number;
  /** Days left including today. */
  daysLeft: number;
  /** Safe to spend today. Never negative. */
  allowanceMinor: number;
  /** allowance − spent today; negative means over today. */
  leftTodayMinor: number;
  underDays: number;
  overDays: IsoDate[];
  days: StripDay[];
}

export function computeAllowance({ today, spendableMinor, dailySpend }: AllowanceInput): AllowanceResult {
  const dates = monthDays(today);
  const total = daysInMonth(today);
  let spentSoFar = 0;
  let underDays = 0;
  const overDays: IsoDate[] = [];

  const days: StripDay[] = dates.map((date, index) => {
    const spent = Math.max(0, dailySpend[date] ?? 0);
    const left = total - index;
    const allowance = Math.max(0, Math.floor((spendableMinor - spentSoFar) / left));
    let state: DayState;
    if (date < today) {
      state = spent <= allowance ? "under" : "over";
      if (state === "under") underDays++;
      else overDays.push(date);
      spentSoFar += spent;
    } else if (date === today) {
      state = "today";
    } else {
      state = "future";
    }
    return { date, state, allowanceMinor: date <= today ? allowance : 0, spentMinor: date <= today ? spent : 0 };
  });

  const todayIndex = dates.indexOf(today);
  const daysLeft = total - todayIndex;
  const remaining = spendableMinor - spentSoFar;
  const allowance = Math.max(0, Math.floor(remaining / daysLeft));
  const spentToday = Math.max(0, dailySpend[today] ?? 0);

  return {
    today,
    spendableMinor,
    spentBeforeTodayMinor: spentSoFar,
    spentTodayMinor: spentToday,
    remainingMinor: remaining,
    daysLeft,
    allowanceMinor: allowance,
    leftTodayMinor: allowance - spentToday,
    underDays,
    overDays,
    days,
  };
}

/**
 * Round a minor-unit allowance down to whole major units for the big display figure (308 EGP).
 */
export function allowanceDisplayMajor(allowanceMinor: number): number {
  return Math.floor(allowanceMinor / 100);
}
