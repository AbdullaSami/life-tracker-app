/**
 * A transaction's history in words, for the dashboard and the app: who changed it, and what changed.
 */
import type { ChangeAction, ChangeSource } from "./enums";
import { formatDayMonth, formatTime, todayIn } from "./dates";
import { formatMoney } from "./money";

export interface SnapshotLike {
  accountId: string;
  categoryId: string | null;
  direction: "in" | "out" | "transfer";
  amountMinor: number;
  currency: string;
  occurredAt: string;
  merchant: string | null;
  note: string | null;
  transferAccountId: string | null;
  projectId: string | null;
  countsAsSavings: boolean;
  settlesTransactionId: string | null;
  /** Older history has no such fields. */
  debtId?: string | null;
  linkAmountMinor?: number | null;
}

export interface ChangeLike {
  action: ChangeAction;
  source: ChangeSource;
  before: SnapshotLike | null;
  after: SnapshotLike | null;
  undoOf: string | null;
}

export interface HistoryLookups {
  account?: (id: string) => string | undefined;
  category?: (id: string) => string | undefined;
  project?: (id: string) => string | undefined;
  timezone?: string;
}

export const changeSourceLabel: Record<ChangeSource, string> = {
  dashboard: "on the dashboard",
  app: "in the app",
  shortcut: "by a Shortcut",
  sms: "from a bank message",
  review: "from the review inbox",
  connector: "by Claude",
  system: "automatically",
};

const actionLabel: Record<ChangeAction, string> = { create: "Added", update: "Edited", delete: "Deleted", restore: "Restored" };
const typeLabel = { in: "Income", out: "Expense", transfer: "Transfer" } as const;

/** "Edited on the dashboard", "Undo: restored in the app". */
export function changeTitle(c: Pick<ChangeLike, "action" | "source" | "undoOf">): string {
  const base = `${actionLabel[c.action]} ${changeSourceLabel[c.source]}`;
  return c.undoOf ? `Undo: ${base.charAt(0).toLowerCase()}${base.slice(1)}` : base;
}

function when(iso: string, tz?: string): string {
  return `${formatDayMonth(todayIn(tz, new Date(iso)))} ${formatTime(iso, tz)}`;
}

/** One line for a whole transaction: "Income 1,500 EGP into Cash, 12 Dec 10:54". */
export function snapshotLine(s: SnapshotLike, l: HistoryLookups = {}): string {
  const name = (id: string | null) => (id ? (l.account?.(id) ?? "an account") : "?");
  const amount = formatMoney(s.amountMinor, s.currency);
  const where =
    s.direction === "transfer"
      ? `from ${name(s.accountId)} to ${name(s.transferAccountId)}`
      : `${s.direction === "in" ? "into" : "from"} ${name(s.accountId)}`;
  const label = s.merchant || s.note;
  return `${typeLabel[s.direction]} ${amount} ${where}${label ? ` (${label})` : ""}, ${when(s.occurredAt, l.timezone)}`;
}

/** What an edit changed, one line per field: "Amount: 1,000 EGP → 1,500 EGP". */
export function changeLines(c: ChangeLike, l: HistoryLookups = {}): string[] {
  if (!c.before || !c.after) {
    const s = c.after ?? c.before;
    return s ? [snapshotLine(s, l)] : [];
  }
  const b = c.before;
  const a = c.after;
  const lines: string[] = [];
  const show = (v: string | null | undefined) => (v ? v : "none");
  const diff = (label: string, x: string, y: string) => x !== y && lines.push(`${label}: ${x} → ${y}`);
  const acc = (id: string | null) => show(id ? (l.account?.(id) ?? "another account") : null);
  const cat = (id: string | null) => show(id ? (l.category?.(id) ?? "another category") : null);
  const proj = (id: string | null) => show(id ? (l.project?.(id) ?? "another project") : null);

  diff("Type", typeLabel[b.direction], typeLabel[a.direction]);
  diff("Amount", formatMoney(b.amountMinor, b.currency), formatMoney(a.amountMinor, a.currency));
  diff(a.direction === "transfer" ? "From" : "Account", acc(b.accountId), acc(a.accountId));
  diff("To", acc(b.transferAccountId), acc(a.transferAccountId));
  diff("Category", cat(b.categoryId), cat(a.categoryId));
  diff("Date", when(b.occurredAt, l.timezone), when(a.occurredAt, l.timezone));
  diff(a.direction === "in" ? "From" : "Merchant", show(b.merchant), show(a.merchant));
  diff("Note", show(b.note), show(a.note));
  diff("Project", proj(b.projectId), proj(a.projectId));
  diff("Counts as savings", b.countsAsSavings ? "yes" : "no", a.countsAsSavings ? "yes" : "no");
  if ((b.settlesTransactionId ?? null) !== (a.settlesTransactionId ?? null)) {
    lines.push(a.settlesTransactionId ? "Linked to the expense it settles" : "Unlinked from the expense it settled");
  }
  if ((b.debtId ?? null) !== (a.debtId ?? null)) {
    lines.push(a.debtId ? (a.direction === "in" ? "Linked to a loan as money borrowed" : "Linked to a loan as money paid back") : "Unlinked from its loan");
  }
  const part = (x: SnapshotLike) => (x.debtId || x.settlesTransactionId ? (x.linkAmountMinor ?? null) : null);
  if (part(b) !== part(a) && (a.debtId || a.settlesTransactionId)) {
    diff("Part linked", part(b) == null ? "all of it" : formatMoney(part(b)!, b.currency), part(a) == null ? "all of it" : formatMoney(part(a)!, a.currency));
  }
  return lines;
}
