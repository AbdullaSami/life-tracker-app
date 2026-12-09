/**
 * Subscriptions and bills: due dates, costs, bank SMS matching and the wording each row shows.
 * Shared by the API, the web dashboard and the iOS app so every screen says the same thing.
 */
import { addDays, addMonths, daysBetween, daysInMonth, formatDayMonth, type IsoDate } from "./dates";
import type { BillingCycle, SubscriptionKind, SubscriptionStatus } from "./enums";
import { formatMoney } from "./money";

/** A charge within ±10% of the usual amount counts as a payment of the item. */
export const MATCH_TOLERANCE_PERCENT = 10;
/** A charge can arrive up to this many days before the due date and still count. */
export const MATCH_EARLY_DAYS = 10;
/** "Due in 3 days": badge, Home agenda and the push reminder. */
export const DUE_SOON_DAYS = 3;

export const cycleMonths = (cycle: BillingCycle): number => (cycle === "yearly" ? 12 : 1);

/**
 * Due date `cycles` cycles after `due` (negative goes back). Keeps the anchor day where the month
 * has it, so a bill due on the 31st goes 31 Jan, 28 Feb, 31 Mar.
 */
export function shiftDue(due: IsoDate, cycle: BillingCycle, cycles: number, anchorDay?: number | null): IsoDate {
  const moved = addMonths(due, cycleMonths(cycle) * cycles);
  const day = Math.min(anchorDay ?? Number(due.slice(8, 10)), daysInMonth(moved));
  return `${moved.slice(0, 8)}${String(day).padStart(2, "0")}`;
}

/** Every due date from `nextDueOn` (even when it is past, as it is still unpaid) up to `until`. */
export function dueDatesUntil(s: { nextDueOn: IsoDate; cycle: BillingCycle; anchorDay?: number | null }, until: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (let i = 0, d = s.nextDueOn; d <= until && i < 400; i++, d = shiftDue(s.nextDueOn, s.cycle, i, s.anchorDay)) out.push(d);
  return out;
}

/** Cost per month: monthly items as they are, yearly items spread over 12 months. */
export function monthlyCostMinor(amountMinor: number, cycle: BillingCycle): number {
  return cycle === "yearly" ? Math.round(amountMinor / 12) : amountMinor;
}

export function yearlyCostMinor(amountMinor: number, cycle: BillingCycle): number {
  return cycle === "yearly" ? amountMinor : amountMinor * 12;
}

// ---------- Bank SMS matching ----------
const words = (s: string) => ` ${s.toUpperCase().replace(/[^A-Z0-9؀-ۿ]+/g, " ").trim()} `;

/** "NETFLIX" matches "NETFLIX.COM AMSTERDAM"; "WE" matches "WE INTERNET" but not "SWEETS". */
export function merchantMatches(match: string | null | undefined, merchant: string | null | undefined): boolean {
  if (!match?.trim() || !merchant?.trim()) return false;
  const m = words(match);
  return m.trim().length > 0 && words(merchant).includes(m);
}

/** Within ±10% of the usual amount; any amount for bills whose amount varies. */
export function amountMatches(chargedMinor: number, usualMinor: number, amountVaries = false): boolean {
  if (amountVaries) return true;
  return Math.abs(chargedMinor - usualMinor) <= (usualMinor * MATCH_TOLERANCE_PERCENT) / 100;
}

// ---------- Wording ----------
export type SubscriptionTone = "neutral" | "nile" | "brass" | "coral";

export interface SubscriptionLike {
  name: string;
  kind: SubscriptionKind;
  amountMinor: number;
  currency: string;
  cycle: BillingCycle;
  nextDueOn: IsoDate;
  trialEndsOn: IsoDate | null;
  status: SubscriptionStatus;
  amountVaries: boolean;
  /** What the last charge was, when it differed from amountMinor. */
  lastChargedMinor: number | null;
  lastPaidOn: IsoDate | null;
}

/** "11 Dec", or "14 Mar 2027" outside this year. */
export function formatDueDate(d: IsoDate, today: IsoDate): string {
  return d.slice(0, 4) === today.slice(0, 4) ? formatDayMonth(d) : `${formatDayMonth(d)} ${d.slice(0, 4)}`;
}

/** The price changed: the last charge differed from the usual amount (bills that vary never do). */
export function hasPriceChange(s: Pick<SubscriptionLike, "lastChargedMinor" | "amountMinor" | "amountVaries">): boolean {
  return !s.amountVaries && s.lastChargedMinor != null && s.lastChargedMinor !== s.amountMinor;
}

/** Amount to show: the latest charge after a price change; "~540 EGP" for bills that vary. */
export function subscriptionAmountLabel(s: Pick<SubscriptionLike, "lastChargedMinor" | "amountMinor" | "amountVaries" | "currency">): string {
  const shown = hasPriceChange(s) ? s.lastChargedMinor! : s.amountMinor;
  return `${s.amountVaries ? "~" : ""}${formatMoney(shown, s.currency)}`;
}

/** "Netflix charged 260 EGP on 1 Dec, usually 240" (iPhone: without the date, which goes on the line below) */
export function priceChangeTitle(s: SubscriptionLike, { withDate = true }: { withDate?: boolean } = {}): string {
  const on = withDate && s.lastPaidOn ? ` on ${formatDayMonth(s.lastPaidOn)}` : "";
  return `${s.name} charged ${formatMoney(s.lastChargedMinor ?? s.amountMinor, s.currency)}${on}, usually ${formatMoney(s.amountMinor, s.currency, { currency: false })}`;
}

/** "Due today", "Due tomorrow", "Due in 3 days", "Overdue since 1 Dec" */
export function dueInLabel(due: IsoDate, today: IsoDate): string {
  const n = daysBetween(today, due);
  if (n < 0) return `Overdue since ${formatDueDate(due, today)}`;
  if (n === 0) return "Due today";
  if (n === 1) return "Due tomorrow";
  return `Due in ${n} days`;
}

/** Paid for the current cycle: a payment since (about) the previous due date. */
export function isPaidThisCycle(s: Pick<SubscriptionLike, "lastPaidOn" | "nextDueOn" | "cycle">, anchorDay?: number | null): boolean {
  if (!s.lastPaidOn) return false;
  return s.lastPaidOn >= addDays(shiftDue(s.nextDueOn, s.cycle, -1, anchorDay), -MATCH_EARLY_DAYS);
}

export interface SubscriptionBadge {
  /** Web table: "Due in 3 days", "Price up from 240", "Trial ends 27 Dec", "Paid 14 Mar 2026" */
  label: string;
  /** iPhone row: "In 3 days", "Price up", "Trial ends", "Paid" */
  short: string;
  tone: SubscriptionTone;
}

/**
 * The one badge a row shows, most urgent first: paused or cancelled, price changed (coral),
 * trial ending (brass), overdue (coral), due within 3 days (brass), paid this cycle (nile), upcoming.
 */
export function subscriptionBadge(s: SubscriptionLike, today: IsoDate): SubscriptionBadge {
  if (s.status === "paused") return { label: "Paused", short: "Paused", tone: "neutral" };
  if (s.status === "cancelled") return { label: "Cancelled", short: "Cancelled", tone: "neutral" };
  if (hasPriceChange(s)) {
    const up = s.lastChargedMinor! > s.amountMinor;
    return { label: `Price ${up ? "up" : "down"} from ${formatMoney(s.amountMinor, s.currency, { currency: false })}`, short: up ? "Price up" : "Price down", tone: "coral" };
  }
  if (s.trialEndsOn && s.trialEndsOn >= today) return { label: `Trial ends ${formatDueDate(s.trialEndsOn, today)}`, short: "Trial ends", tone: "brass" };
  const n = daysBetween(today, s.nextDueOn);
  if (n < 0) return { label: dueInLabel(s.nextDueOn, today), short: "Overdue", tone: "coral" };
  if (n <= DUE_SOON_DAYS) return { label: dueInLabel(s.nextDueOn, today), short: n === 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`, tone: "brass" };
  if (isPaidThisCycle(s)) {
    const on = s.cycle === "yearly" ? `${formatDayMonth(s.lastPaidOn!)} ${s.lastPaidOn!.slice(0, 4)}` : formatDueDate(s.lastPaidOn!, today);
    return { label: `Paid ${on}`, short: "Paid", tone: "nile" };
  }
  return { label: "Upcoming", short: n <= 30 ? `In ${n} days` : s.cycle === "yearly" ? "Yearly" : "Monthly", tone: "neutral" };
}

/** Web table second line: "Bill", "Bill · amount varies", "Subscription · free trial" */
export function subscriptionKindLabel(s: Pick<SubscriptionLike, "kind" | "amountVaries" | "trialEndsOn">, today: IsoDate): string {
  const kind = s.kind === "bill" ? "Bill" : "Subscription";
  if (s.trialEndsOn && s.trialEndsOn >= today) return `${kind} · free trial`;
  return s.amountVaries ? `${kind} · amount varies` : kind;
}

/**
 * iPhone row second line:
 *   "Bill · 11 Dec · CIB ••4417", "Monthly · 18 Dec · CIB ••4417", "Bill · 15 Dec · amount varies",
 *   "Trial ends 27 Dec, then 100 EGP monthly"
 */
export function subscriptionMeta(s: SubscriptionLike, today: IsoDate, accountLabel?: string | null): string {
  if (s.status === "active" && s.trialEndsOn && s.trialEndsOn >= today) {
    return `Trial ends ${formatDueDate(s.trialEndsOn, today)}, then ${formatMoney(s.amountMinor, s.currency)} ${s.cycle}`;
  }
  const first = s.kind === "bill" ? "Bill" : s.cycle === "yearly" ? "Yearly" : "Monthly";
  const last = s.amountVaries ? "amount varies" : accountLabel;
  return [first, formatDueDate(s.nextDueOn, today), last].filter(Boolean).join(" · ");
}

/** Logo chip text when there is no logo: "Internet, WE" -> "WE", "Netflix" -> "N", "iCloud+ 50 GB" -> "iC". */
export function subscriptionChip(name: string): string {
  const afterComma = name.split(",").pop()!.trim();
  if (name.includes(",") && afterComma.length <= 4) return afterComma.toUpperCase();
  const first = name.trim().split(/\s+/)[0] ?? "?";
  // Keep a lower-case brand prefix the way it is written: iCloud, eBay
  return /^[a-z][A-Z]/.test(first) ? first.slice(0, 2) : first.charAt(0).toUpperCase();
}
