/**
 * API contract: every request body and response item for /api/v1, shared by the
 * Next.js route handlers (validation) and the iOS app (typed client).
 *
 * Conventions: ids are UUID strings, money is integer minor units + currency,
 * dates are "YYYY-MM-DD", timestamps are ISO 8601 strings.
 */
import { z } from "zod";
import * as E from "./enums";
import { currencies } from "./money";

// ---------- Primitives ----------
export const id = z.uuid();
export const dateString = z.iso.date();
export const timestamp = z.iso.datetime({ offset: true });
export const minor = z.number().int();
export const positiveMinor = z.number().int().positive();
export const currency = z.enum(currencies);
export const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const list = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

/**
 * PATCH schema from a create schema: every field optional and NO defaults.
 * (Zod 4 still applies `.default()` inside `.partial()`, which would reset fields on update.)
 */
export function patchOf<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([k, v]) => [k, (v instanceof z.ZodDefault ? (v.unwrap() as z.ZodType) : (v as z.ZodType)).optional()]),
  );
  return z.object(shape) as unknown as z.ZodObject<{
    [K in keyof T]: z.ZodOptional<T[K] extends z.ZodDefault<infer I extends z.ZodType> ? I : T[K]>;
  }>;
}

export const listQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const apiError = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});
export type ApiError = z.infer<typeof apiError>;

// ---------- Banks and accounts ----------
export const bank = z.object({
  id,
  name: z.string(),
  logoUrl: z.string().nullable(),
  color: hexColor.nullable(),
  smsSenders: z.array(z.string()),
  createdAt: timestamp,
});
export const bankInput = z.object({
  name: z.string().min(1).max(80),
  color: hexColor.nullable().optional(),
  smsSenders: z.array(z.string().min(1).max(40)).default([]),
});
export const bankPatch = patchOf(bankInput);

export const account = z.object({
  id,
  bankId: id.nullable(),
  name: z.string(),
  kind: z.enum(E.accountKinds),
  /** Masked, e.g. "•••• 4821". The full number is never returned. */
  numberMasked: z.string().nullable(),
  last4: z.string().nullable(),
  /** Last 4 digits of the card linked to this account; card SMS carry these instead of the account number */
  cardLast4: z.string().nullable(),
  currency,
  openingBalanceMinor: minor,
  balanceMinor: minor,
  isSavings: z.boolean(),
  archived: z.boolean(),
});
export const accountInput = z.object({
  bankId: id.nullable().optional(),
  name: z.string().min(1).max(80),
  kind: z.enum(E.accountKinds),
  /** Full account number; stored encrypted. */
  number: z.string().max(40).optional(),
  last4: z.string().regex(/^\d{4}$/).optional(),
  cardLast4: z.string().regex(/^\d{4}$/).nullable().optional(),
  currency: currency.default("EGP"),
  openingBalanceMinor: minor.default(0),
  isSavings: z.boolean().default(false),
});
export const accountPatch = patchOf(accountInput).extend({ archived: z.boolean().optional() });

// ---------- Categories, transactions, budgets, savings ----------
export const category = z.object({
  id,
  name: z.string(),
  kind: z.enum(E.categoryKinds),
  color: hexColor.nullable(),
  /** lucide icon name */
  icon: z.string().nullable(),
  /** Fixed bills do not count toward the daily allowance. */
  isFixed: z.boolean(),
  /** Income only: money in with this category pays you back for an expense, and can point at that expense. */
  settlesExpenses: z.boolean(),
  archived: z.boolean(),
});
export const categoryPatch = z.object({
  name: z.string().min(1).max(60).optional(),
  color: hexColor.nullable().optional(),
  icon: z.string().max(40).nullable().optional(),
  isFixed: z.boolean().optional(),
  settlesExpenses: z.boolean().optional(),
  archived: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});
export const categoryInput = z.object({
  name: z.string().min(1).max(60),
  kind: z.enum(E.categoryKinds).default("expense"),
  color: hexColor.nullable().optional(),
  icon: z.string().max(40).nullable().optional(),
  isFixed: z.boolean().default(false),
  settlesExpenses: z.boolean().default(false),
});

/** The expense an income pays you back for, as shown next to that income. */
export const settledExpense = z.object({
  id,
  merchant: z.string().nullable(),
  note: z.string().nullable(),
  amountMinor: positiveMinor,
  currency,
  occurredAt: timestamp,
});

export const transaction = z.object({
  id,
  accountId: id,
  categoryId: id.nullable(),
  direction: z.enum(E.directions),
  amountMinor: positiveMinor,
  currency,
  /** Amount in the base currency (EGP) at the day's rate. */
  baseAmountMinor: positiveMinor,
  occurredAt: timestamp,
  merchant: z.string().nullable(),
  note: z.string().nullable(),
  source: z.enum(E.transactionSources),
  transferAccountId: id.nullable(),
  smsMessageId: id.nullable(),
  projectId: id.nullable(),
  /** Money into a savings account counts as saved, money out of one comes off it. False: it doesn't count. */
  countsAsSavings: z.boolean(),
  /** Income that settles an expense: the expense it pays you back for. */
  settlesTransactionId: id.nullable(),
  /** That expense, for showing it next to the income. */
  settles: settledExpense.nullable(),
  /** Expenses: how much of it has been paid back so far, in the expense's currency (0 when none). */
  paidBackMinor: z.number().int().nonnegative(),
  /** A fee recorded for another transaction (another bank's ATM fee for a withdrawal): that transaction. */
  feeForTransactionId: id.nullable(),
  /** Cash withdrawals: the other bank's ATM fee recorded with it, or null. */
  atmFee: z.object({ id, amountMinor: positiveMinor, currency }).nullable(),
  /** A balance adjustment from a cash check: moves the balance only, never income, spending or saved. */
  isAdjustment: z.boolean(),
  /** Saved from a bank message about an InstaPay transfer you sent (you can mark that you got cash for it). */
  instapay: z.boolean().optional(),
  /**
   * Money you borrowed (in) or paid back (out) on a loan (see debt): the loan. Moves the balance only, never
   * income, spending or saved. Optional: a transaction cached on the phone before this field existed has none.
   */
  debtId: id.nullable().optional(),
  /**
   * The part of it the loan (debtId) or the expense it settles covers, when less than all of it. The rest counts
   * as it would without the link. Null or missing: all of it.
   */
  linkAmountMinor: positiveMinor.nullable().optional(),
  /**
   * Only in the list of money to link to an expense someone owes you for: how much of it is still free (one
   * transfer can pay back several expenses). Missing: all of it.
   */
  linkFreeMinor: minor.nonnegative().optional(),
});
export const transactionInput = z
  .object({
    accountId: id,
    categoryId: id.nullable().optional(),
    direction: z.enum(E.directions).default("out"),
    amountMinor: positiveMinor,
    currency: currency.optional(),
    occurredAt: timestamp.optional(),
    merchant: z.string().max(120).nullable().optional(),
    note: z.string().max(500).nullable().optional(),
    transferAccountId: id.nullable().optional(),
    projectId: id.nullable().optional(),
    /** Income only: mark this project payment (collection) as collected by this transaction. */
    collectionId: id.nullable().optional(),
    /** Only matters when money moves into or out of a savings account. Default true. */
    countsAsSavings: z.boolean().optional(),
    /** Income in a category that settles expenses only: the expense this money pays you back for. */
    settlesTransactionId: id.nullable().optional(),
    /** Cash withdrawals in EGP only: taken at another bank's ATM, so record its 5 EGP fee with it. */
    atmFee: z.boolean().optional(),
    /** You were warned these transactions look like the same money, and saved anyway: stop flagging the pair. */
    notDuplicateOf: z.array(id).max(20).optional(),
  })
  .refine((t) => t.direction !== "transfer" || !!t.transferAccountId, {
    message: "A transfer needs the account it goes to",
    path: ["transferAccountId"],
  });
export const transactionPatch = z.object({
  accountId: id.optional(),
  categoryId: id.nullable().optional(),
  direction: z.enum(E.directions).optional(),
  amountMinor: positiveMinor.optional(),
  currency: currency.optional(),
  occurredAt: timestamp.optional(),
  merchant: z.string().max(120).nullable().optional(),
  note: z.string().max(500).nullable().optional(),
  transferAccountId: id.nullable().optional(),
  projectId: id.nullable().optional(),
  collectionId: id.nullable().optional(),
  countsAsSavings: z.boolean().optional(),
  settlesTransactionId: id.nullable().optional(),
  /** Cash withdrawals in EGP only: add (true) or remove (false) the other bank's ATM fee. Left out: kept as it is. */
  atmFee: z.boolean().optional(),
  /** You were warned these transactions look like the same money, and saved anyway: stop flagging the pair. */
  notDuplicateOf: z.array(id).max(20).optional(),
});
export const transactionQuery = listQuery.extend({
  q: z.string().optional(),
  accountId: id.optional(),
  bankId: id.optional(),
  categoryId: id.optional(),
  projectId: id.optional(),
  direction: z.enum(E.directions).optional(),
  source: z.enum(E.transactionSources).optional(),
  /** Month filter "2026-12" (overrides from/to). */
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

/** Account statement (كشف حساب): one account or all of them, between two days, as a spreadsheet or a PDF. */
export const statementFormats = ["pdf", "xlsx"] as const;
export const statementQuery = z
  .object({
    /** Leave out for every account (one section per account). */
    accountId: id.optional(),
    from: dateString,
    to: dateString,
    format: z.enum(statementFormats).default("pdf"),
  })
  .refine((q) => q.from <= q.to, { message: "The start day must be on or before the end day", path: ["to"] });
/** A short-lived link to the statement file, for the app (it opens in the browser, which can share or save it). */
export const statementLink = z.object({ url: z.string(), expiresAt: timestamp });

/** Expenses an income can settle. include: the expense it already points at, so it stays in the list. */
export const settleableQuery = z.object({ include: id.optional() });

// ---------- Owed to me ----------
/** An income that paid you back (part of) an expense. */
export const owedPayback = z.object({
  id,
  merchant: z.string().nullable(),
  note: z.string().nullable(),
  /** The part of the money that paid this expense back. */
  amountMinor: positiveMinor,
  /** All of the money in that transaction (more than amountMinor when only part of it paid this back). */
  totalMinor: positiveMinor,
  currency,
  occurredAt: timestamp,
  accountId: id,
  /** The person in a split bill this money came from; null when not said. Older answers have no such field. */
  shareId: id.nullable().optional(),
});
/** One other person's share of a bill you split, and what they gave back for it (in the expense's currency). */
export const splitShare = z.object({
  id,
  name: z.string(),
  shareMinor: positiveMinor,
  paidBackMinor: minor.nonnegative(),
  /** Still owed (0 when paid, or the whole bill was settled or forgiven). */
  remainingMinor: minor.nonnegative(),
  status: z.enum(E.owedStatuses),
});
/**
 * An expense you paid for someone else. Paid back = incomes that settle it (in the expense's currency).
 * owedBy / owedMinor are null for an expense you never marked, listed only because money already came
 * back for it: you can set what is owed.
 */
export const owedItem = z.object({
  expense: transaction,
  owedBy: z.string().nullable(),
  /** How much of the expense others owe you, in the expense's currency. */
  owedMinor: positiveMinor.nullable(),
  paidBackMinor: minor.nonnegative(),
  /** Still owed (0 when paid, settled, forgiven or not marked). */
  remainingMinor: minor.nonnegative(),
  /** remainingMinor in the base currency, at the expense's own rate. */
  remainingBaseMinor: minor.nonnegative(),
  /** null when not marked. */
  status: z.enum(E.owedStatuses).nullable(),
  /** When you marked it settled or forgiven. */
  closedAt: timestamp.nullable(),
  /** Incomes that paid it back, oldest first. */
  paybacks: z.array(owedPayback),
  /**
   * A bill split between people: each other person's share, in the order given. Empty when not split (one
   * person, or several named together). Older answers have no such field.
   */
  shares: z.array(splitShare).optional(),
  /** Your own share of a split bill (the expense less the others' shares); null when not split. */
  myShareMinor: minor.nonnegative().nullable().optional(),
});
export const owedOverview = z.object({
  /** Still owed, newest first. */
  open: z.array(owedItem),
  /** Paid back, settled or forgiven, newest first (up to 50). */
  closed: z.array(owedItem),
  /** Money came back for these but you never said how much is owed, newest first (up to 50). */
  unmarked: z.array(owedItem),
  /** Everything still owed, in the base currency. */
  totalRemainingMinor: minor.nonnegative(),
  currency,
});
/** Mark an expense as paid for someone: who owes you and how much of it (at most the expense's amount). */
export const owedInput = z.object({
  owedBy: z.string().trim().min(1).max(120),
  amountMinor: positiveMinor,
});
/**
 * Split a bill you paid between people, you included: each other person's name and share (an existing share's id
 * keeps the money that person already gave back). Your share is what is left. Replaces "who owes you" with these
 * names and what is owed with the sum of their shares.
 */
export const splitInput = z.object({
  people: z
    .array(
      z.object({
        id: id.optional(),
        name: z.string().trim().min(1).max(60),
        shareMinor: positiveMinor,
      }),
    )
    .min(1)
    .max(30),
});
/** Close it by hand (settled outside the app, or forgiven), or open it again (null). */
export const owedClose = z.object({ closed: z.enum(E.owedClosures).nullable() });
/**
 * Money someone gave back for an expense they owe you for: recorded as income into an account, pointed at the
 * expense, so balances move and it never counts as income. settle: also mark the rest settled (when less than
 * what is still owed came back).
 */
export const owedPaybackInput = z.object({
  amountMinor: positiveMinor,
  accountId: id,
  occurredAt: timestamp.optional(),
  /** Who paid; defaults to who owes you. */
  merchant: z.string().trim().max(120).optional(),
  /** An income category that settles expenses; defaults to the first one. */
  categoryId: id.optional(),
  /** In a split bill: whose share this pays back (the name is the default for merchant). */
  shareId: id.optional(),
  settle: z.boolean().default(false),
});
/**
 * Money already recorded (an InstaPay or transfer in from a bank message) is the pay-back: link it to the expense
 * instead of recording new money. amountMinor: how much of it paid this back (at most all of it).
 */
export const owedLinkInput = z.object({
  transactionId: id,
  amountMinor: positiveMinor,
  /** In a split bill: whose share this pays back. */
  shareId: id.optional(),
  settle: z.boolean().default(false),
});

// ---------- I owe (money you borrowed) ----------
/** Money in (borrowed) or out (paid back) on a loan. */
export const debtMove = z.object({
  id,
  accountId: id,
  /** The part of the money that counts towards the loan. */
  amountMinor: positiveMinor,
  /** All of the money in that transaction (more than amountMinor when only part of it went to the loan). */
  totalMinor: positiveMinor,
  currency,
  occurredAt: timestamp,
  merchant: z.string().nullable(),
  note: z.string().nullable(),
});
/**
 * Money you borrowed from someone: what came into your accounts (borrows) and what you paid back (repayments),
 * all in the loan's currency. Neither counts as income, spending or saved.
 */
export const debt = z.object({
  id,
  lender: z.string(),
  note: z.string().nullable(),
  currency,
  borrowedMinor: minor.nonnegative(),
  repaidMinor: minor.nonnegative(),
  /** Still to pay back (0 when repaid, settled or forgiven). */
  remainingMinor: minor.nonnegative(),
  /** remainingMinor in the base currency, at the borrows' own rate. */
  remainingBaseMinor: minor.nonnegative(),
  status: z.enum(E.debtStatuses),
  /** When you marked it settled or forgiven. */
  closedAt: timestamp.nullable(),
  createdAt: timestamp,
  /** Oldest first. */
  borrows: z.array(debtMove),
  repayments: z.array(debtMove),
});
export const debtOverview = z.object({
  /** Still to pay back, newest first. */
  open: z.array(debt),
  /** Repaid, settled or forgiven, newest first (up to 50). */
  closed: z.array(debt),
  /** What you still owe each person, biggest first (base currency). */
  people: z.array(z.object({ lender: z.string(), remainingBaseMinor: minor.nonnegative(), count: z.number().int().positive() })),
  /** Everything still to pay back, in the base currency. */
  totalRemainingMinor: minor.nonnegative(),
  currency,
});
/** You borrowed money: from whom, how much and which account it went into. */
export const debtInput = z.object({
  lender: z.string().trim().min(1).max(120),
  amountMinor: positiveMinor,
  accountId: id,
  occurredAt: timestamp.optional(),
  note: z.string().trim().max(500).optional(),
});
/** Rename the lender, change the note, or close it by hand (settled outside the app, forgiven) or open it again (null). */
export const debtPatch = z.object({
  lender: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().max(500).nullable().optional(),
  closed: z.enum(E.owedClosures).nullable().optional(),
});
/** More money borrowed on the same loan, or money paid back: how much, and which account it came into or left. */
export const debtMoveInput = z.object({
  amountMinor: positiveMinor,
  accountId: id,
  occurredAt: timestamp.optional(),
  note: z.string().trim().max(500).optional(),
});
/**
 * Money already recorded (an expense or InstaPay from a bank message) is the repayment: link it to the loan
 * instead of recording new money. amountMinor: how much of it paid the loan back (at most all of it).
 */
export const debtLinkInput = z.object({
  transactionId: id,
  amountMinor: positiveMinor,
});

/** "Log cash expense" Shortcut: dictated amount and note. */
export const quickExpenseInput = z.object({
  amount: z.union([z.number().positive(), z.string().min(1)]),
  note: z.string().max(500).optional(),
  accountId: id.optional(),
});

export const budget = z.object({
  id,
  /** First day of the month. */
  month: dateString,
  /** null = the month's total spending budget */
  categoryId: id.nullable(),
  amountMinor: minor,
});
export const budgetInput = z.object({
  month: dateString,
  categoryId: id.nullable().default(null),
  amountMinor: minor.nonnegative(),
});

export const savingsGoal = z.object({
  id,
  name: z.string(),
  targetMinor: positiveMinor,
  savedMinor: minor,
  monthlyMinor: minor,
  currency,
  targetDate: dateString.nullable(),
  progressPercent: z.number().int(),
  /** When the goal is reached at the monthly amount (first day of that month). */
  expectedFinishOn: dateString.nullable(),
  /** Monthly amount that reaches the goal by targetDate, when the current pace is too slow. */
  neededMonthlyMinor: minor.nullable(),
  archived: z.boolean(),
});
export const savingsGoalInput = z.object({
  name: z.string().min(1).max(80),
  targetMinor: positiveMinor,
  savedMinor: minor.nonnegative().default(0),
  monthlyMinor: minor.nonnegative().default(0),
  currency: currency.default("EGP"),
  targetDate: dateString.nullable().optional(),
});
export const savingsGoalPatch = patchOf(savingsGoalInput).extend({ archived: z.boolean().optional() });

// ---------- Monthly report and safe to spend ----------
export const categorySpend = z.object({
  categoryId: id.nullable(),
  name: z.string(),
  color: hexColor.nullable(),
  spentMinor: minor,
  /** Share of the month's variable spending, 0..100 */
  sharePercent: z.number().int(),
  budgetMinor: minor.nullable(),
  /** spent / budget, 0..100+ (null without a budget) */
  budgetPercent: z.number().int().nullable(),
  /** Average of the 3 months before this one */
  averageMinor: minor,
});
export const moneySummary = z.object({
  month: dateString,
  currency,
  incomeMinor: minor,
  /** Income in other currencies, before conversion: [{ currency: "USD", amountMinor: 30000 }] */
  foreignIncome: z.array(z.object({ currency: z.string(), amountMinor: minor })),
  /** Variable spending (no fixed bills, no transfers) */
  spentMinor: minor,
  spendableMinor: minor,
  fixedBillsMinor: minor,
  fixedBillsCount: z.number().int(),
  /**
   * Net saved this month: money that came into savings accounts (and counts as savings) minus money that left
   * them, plus a savings account's opening balance in the month it was set. Transfers between two savings
   * accounts don't count. Can be negative.
   */
  savedMinor: minor,
  savingRatePercent: z.number().int(),
  byCategory: z.array(categorySpend),
  topMerchants: z.array(z.object({ merchant: z.string(), spentMinor: minor, count: z.number().int() })),
  /** Categories at 80% of their budget or more, highest first */
  budgetAlerts: z.array(categorySpend),
});
export const safeToSpend = z.object({
  today: dateString,
  currency,
  allowanceMinor: minor,
  remainingMinor: minor,
  daysLeft: z.number().int(),
  spendableMinor: minor,
  fixedBillsMinor: minor,
  savingsMinor: minor,
  spentTodayMinor: minor,
  leftTodayMinor: minor,
  underDays: z.number().int(),
  overDays: z.array(dateString),
  days: z.array(z.object({ date: dateString, state: z.enum(["under", "over", "today", "future"]), allowanceMinor: minor, spentMinor: minor })),
});

// ---------- Subscriptions and bills ----------
export const subscription = z.object({
  id,
  name: z.string(),
  kind: z.enum(E.subscriptionKinds),
  /** The usual amount. For bills whose amount varies: the last amount charged, shown as "~540 EGP". */
  amountMinor: positiveMinor,
  currency,
  cycle: z.enum(E.billingCycles),
  nextDueOn: dateString,
  accountId: id.nullable(),
  categoryId: id.nullable(),
  logoUrl: z.string().nullable(),
  /** Text matched against bank SMS merchant names to mark payments as paid. */
  merchantMatch: z.string().nullable(),
  trialEndsOn: dateString.nullable(),
  status: z.enum(E.subscriptionStatuses),
  /** Electricity, water: any amount from the merchant counts as a payment. */
  amountVaries: z.boolean(),
  /** Set when the last charge differed from amountMinor (a price change). */
  lastChargedMinor: minor.nullable(),
  lastPaidOn: dateString.nullable(),
});
export const subscriptionInput = z.object({
  name: z.string().trim().min(1).max(80),
  kind: z.enum(E.subscriptionKinds),
  amountMinor: positiveMinor,
  currency: currency.default("EGP"),
  cycle: z.enum(E.billingCycles).default("monthly"),
  nextDueOn: dateString,
  accountId: id.nullable().optional(),
  categoryId: id.nullable().optional(),
  merchantMatch: z.string().trim().max(80).nullable().optional(),
  trialEndsOn: dateString.nullable().optional(),
  amountVaries: z.boolean().default(false),
});
export const subscriptionPatch = patchOf(subscriptionInput).extend({
  status: z.enum(E.subscriptionStatuses).optional(),
  /** null = keep the usual amount and forget the price change. (Changing amountMinor also clears it.) */
  lastChargedMinor: z.null().optional(),
});
export const subscriptionQuery = z.object({
  status: z.enum(E.subscriptionStatuses).optional(),
  kind: z.enum(E.subscriptionKinds).optional(),
});
export const subscriptionPayment = z.object({
  id,
  subscriptionId: id,
  transactionId: id.nullable(),
  amountMinor: positiveMinor,
  currency,
  paidOn: dateString,
  /** The due date this payment covered (null for payments from before it was recorded). */
  dueOn: dateString.nullable(),
  /** Marked automatically from a bank SMS. */
  matched: z.boolean(),
});
export const markPaidInput = z.object({
  paidOn: dateString.optional(),
  amountMinor: positiveMinor.optional(),
  /** Link an existing transaction (it then stops counting as day-to-day spending). */
  transactionId: id.optional(),
  /** Also add the payment as an expense (cash bills, or a bank that sends no SMS). */
  recordTransaction: z.boolean().default(false),
  /** Account for the recorded expense; defaults to the item's account. */
  accountId: id.optional(),
});
export const subscriptionDue = z.object({ subscriptionId: id, dueOn: dateString, amountMinor: positiveMinor, currency });
export const subscriptionsOverview = z.object({
  today: dateString,
  /** Base currency of the totals */
  currency,
  activeCount: z.number().int(),
  /** Monthly items plus yearly items / 12 */
  monthlyTotalMinor: minor,
  yearlyTotalMinor: minor,
  next30: z.object({ totalMinor: minor, count: z.number().int() }),
  paidThisMonth: z.object({ totalMinor: minor, count: z.number().int(), matchedCount: z.number().int() }),
  /** Due dates in the next `days` days, overdue ones first, soonest first */
  upcoming: z.array(subscriptionDue),
  /** Payments in the last 90 days, newest first */
  recentPayments: z.array(subscriptionPayment),
});

// ---------- Bank SMS ----------
export const smsIngestInput = z.object({
  sender: z.string().min(1).max(60),
  body: z.string().min(1).max(2000),
  /** When the phone received it. Defaults to now. */
  receivedAt: timestamp.optional(),
});
export const smsMessage = z.object({
  id,
  sender: z.string(),
  body: z.string(),
  receivedAt: timestamp,
  status: z.enum(E.smsStatuses),
  bankId: id.nullable(),
  ruleId: id.nullable(),
  transactionId: id.nullable(),
  /** What the parser could read, used to prefill the review form. */
  suggestion: z
    .object({
      direction: z.enum(E.directions).optional(),
      amountMinor: positiveMinor.optional(),
      currency: z.string().optional(),
      merchant: z.string().optional(),
      last4: z.string().optional(),
      balanceMinor: minor.optional(),
      accountId: id.optional(),
      categoryId: id.optional(),
      /** "rule" = a parser rule matched but something was missing; "guess" = best guess from the text */
      from: z.enum(["rule", "guess"]).optional(),
      /** Why it needs review, e.g. "No account ending 4417" */
      reason: z.string().optional(),
      /** The balance in the SMS agrees with the account balance after this transaction */
      balanceMatches: z.boolean().optional(),
      /** A cash withdrawal at another bank's ATM: its 5 EGP fee is added when you confirm */
      atmFee: z.boolean().optional(),
    })
    .nullable(),
  bankName: z.string().nullable(),
  /** The message is about an InstaPay transfer you sent (you can confirm it as cash you got for it). */
  instapay: z.boolean().optional(),
});
export const smsIngestResult = z.object({
  id,
  status: z.enum(E.smsStatuses),
  transactionId: id.nullable(),
});
/** A transaction about to be saved, to look for others that are likely the same money. */
export const duplicateCheck = z.object({
  accountId: id,
  direction: z.enum(E.directions),
  amountMinor: positiveMinor,
  currency: currency.optional(),
  transferAccountId: id.nullable().optional(),
  occurredAt: timestamp.optional(),
  /** Editing: the transaction itself, so it doesn't match itself. */
  excludeId: id.optional(),
});
/** Two transactions that look like the same money (newer first). */
export const duplicatePair = z.object({ a: transaction, b: transaction });
export const duplicateDismiss = z.object({ a: id, b: id });

/** A transaction as it was at one point in its history (the stored row). */
export const transactionSnapshot = z.object({
  accountId: id,
  categoryId: id.nullable(),
  direction: z.enum(E.directions),
  amountMinor: positiveMinor,
  currency: z.string(),
  baseAmountMinor: positiveMinor,
  occurredAt: timestamp,
  merchant: z.string().nullable(),
  note: z.string().nullable(),
  source: z.enum(E.transactionSources),
  transferAccountId: id.nullable(),
  smsMessageId: id.nullable(),
  projectId: id.nullable(),
  countsAsSavings: z.boolean(),
  settlesTransactionId: id.nullable(),
  /** Older history has no such field. */
  feeForTransactionId: id.nullable().optional(),
  /** Missing in changes recorded before adjustments existed (= false). */
  isAdjustment: z.boolean().optional(),
  /** The loan it borrowed or paid back. Older history has no such field. */
  debtId: id.nullable().optional(),
  /** The part of it the loan or the settled expense covers. Older history has no such field (= all of it). */
  linkAmountMinor: positiveMinor.nullable().optional(),
  createdAt: timestamp,
});
export const transactionChange = z.object({
  id,
  transactionId: id,
  action: z.enum(E.changeActions),
  source: z.enum(E.changeSources),
  /** null for create / restore */
  before: transactionSnapshot.nullable(),
  /** null for delete */
  after: transactionSnapshot.nullable(),
  changedAt: timestamp,
  /** The change this one undid, when it is an undo. */
  undoOf: id.nullable(),
  /** When this change was undone (by a later change). */
  undoneAt: timestamp.nullable(),
  /** It can be undone now: not undone yet, and the transaction is still exactly as this change left it. */
  canUndo: z.boolean(),
});
export const undoResult = z.object({ change: transactionChange, transaction: transaction.nullable() });

/** Cash check: the money you counted in an account, in its currency (minor units, 0 or more). */
export const reconcileCheckInput = z.object({ countedMinor: z.number().int().nonnegative() });
/** Record a balance adjustment so the balance equals what you counted. */
export const reconcileInput = reconcileCheckInput.extend({ note: z.string().max(300).nullable().optional() });
export const reconcileCause = z.object({
  kind: z.enum(["recent_change", "duplicate", "same_amount", "wrong_direction"]),
  /** The transaction to open and fix */
  transaction: transaction,
  /** A duplicate: the other record of the same money */
  other: transaction.nullable(),
  /** A recent change: the change to undo */
  change: transactionChange.nullable(),
  /** How much closer to what you counted the balance gets if this is fixed */
  closesMinor: positiveMinor,
  /** Fixing this alone makes the balance equal what you counted */
  exact: z.boolean(),
});
export const reconcileCheck = z.object({
  accountId: id,
  currency,
  balanceMinor: minor,
  countedMinor: minor,
  /** Balance − counted: positive when the app shows more than you have */
  differenceMinor: minor,
  /** Likely causes, strongest first (from the last `days` days) */
  causes: z.array(reconcileCause),
  days: z.number().int().positive(),
});
export const reconcileResult = z.object({
  /** The adjustment, or null when the balance already matched */
  transaction: transaction.nullable(),
  balanceMinor: minor,
});

export const reviewAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), transaction: transactionInput.optional() }),
  z.object({ action: z.literal("ignore") }),
]);

export const parserRule = z.object({
  id,
  bankId: id,
  name: z.string(),
  /** JavaScript regex with named groups: amount, currency, merchant, last4, balance. Case-insensitive. */
  pattern: z.string(),
  action: z.enum(E.parserRuleActions),
  /** Lower runs first */
  priority: z.number().int(),
  enabled: z.boolean(),
  sample: z.string().nullable(),
  matchCount: z.number().int(),
});
export const parserRuleInput = z.object({
  bankId: id,
  name: z.string().min(1).max(80),
  pattern: z.string().min(1).max(1000),
  action: z.enum(E.parserRuleActions),
  priority: z.number().int().default(100),
  enabled: z.boolean().default(true),
  sample: z.string().max(2000).nullable().optional(),
});
export const parserRulePatch = patchOf(parserRuleInput);
export const parserRuleTestInput = z.object({
  pattern: z.string().min(1),
  sample: z.string().min(1),
});

// ---------- Portfolio messages ----------
export const contactInput = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(200),
  company: z.string().trim().max(120).optional(),
  projectType: z.string().trim().max(120).optional(),
  budget: z.string().trim().max(120).optional(),
  message: z.string().trim().min(1).max(5000),
  /** Page the form was sent from, e.g. "/contact". */
  page: z.string().max(200).optional(),
  /** Cloudflare Turnstile token from the form. */
  turnstileToken: z.string().min(1),
  /** Honeypot: a hidden field people leave empty. Filled in = a bot; stored as spam. */
  website: z.string().max(500).optional(),
});
export const contactMessage = z.object({
  id,
  siteId: id.nullable(),
  /** "Portfolio" (the contact site's name) */
  siteName: z.string().nullable(),
  name: z.string(),
  email: z.string(),
  company: z.string().nullable(),
  projectType: z.string().nullable(),
  budget: z.string().nullable(),
  body: z.string(),
  page: z.string().nullable(),
  status: z.enum(E.messageStatuses),
  projectId: id.nullable(),
  createdAt: timestamp,
});
/** Inbox = new, read and replied messages not turned into projects; projects = turned into one; spam. */
export const messageViews = ["inbox", "projects", "spam"] as const;
export const messageQuery = z.object({
  view: z.enum(messageViews).default("inbox"),
  q: z.string().max(200).optional(),
});
export const messagePatch = z.object({ status: z.enum(E.messageStatuses) });
export const messageCounts = z.object({
  new: z.number().int(),
  /** All messages in the Spam tab */
  spam: z.number().int(),
  /** Spam this calendar month */
  spamThisMonth: z.number().int(),
});
export const convertMessageInput = z.object({
  projectName: z.string().trim().min(1).max(120),
  area: z.enum(E.projectAreas).default("freelance"),
  firstTaskTitle: z.string().trim().min(1).max(200),
});
export const contactSite = z.object({
  id,
  domain: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  messagesThisMonth: z.number().int(),
  spamThisMonth: z.number().int(),
});
const domainField = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(200)
  .regex(/^[a-z0-9.-]+\.[a-z]{2,}$|^localhost$/, "Domain only, like yourdomain.dev (no https://)");
export const contactSiteInput = z.object({
  domain: domainField,
  name: z.string().trim().min(1).max(80),
  enabled: z.boolean().default(true),
});
export const contactSitePatch = patchOf(contactSiteInput);

// ---------- Tasks and projects ----------
export const project = z.object({
  id,
  name: z.string(),
  area: z.enum(E.projectAreas),
  status: z.enum(E.projectStatuses),
  dueOn: dateString.nullable(),
  openTaskCount: z.number().int(),
  /** What the project may cost, and what it pays, in `currency`. */
  budgetMinor: z.number().int().nullable(),
  incomeMinor: z.number().int().nullable(),
  currency,
  /** Expenses tagged to the project. */
  spentMinor: z.number().int(),
  /** Collections that landed, and the whole of what was planned. */
  collectedMinor: z.number().int(),
  plannedMinor: z.number().int(),
  milestoneCount: z.number().int(),
  milestonesDone: z.number().int(),
  /** The secret of the client's read-only link; null while the project is not shared. */
  shareToken: z.string().nullable(),
});
const projectMoney = z.number().int().positive().max(1_000_000_000_00);
export const projectInput = z.object({
  name: z.string().trim().min(1).max(120),
  area: z.enum(E.projectAreas),
  status: z.enum(E.projectStatuses).default("active"),
  dueOn: dateString.nullable().optional(),
  budgetMinor: projectMoney.nullable().optional(),
  incomeMinor: projectMoney.nullable().optional(),
  currency: currency.optional(),
});
export const projectPatch = patchOf(projectInput);

export const milestone = z.object({
  id,
  projectId: id,
  title: z.string(),
  notes: z.string().nullable(),
  dueOn: dateString.nullable(),
  done: z.boolean(),
  completedAt: timestamp.nullable(),
  /** Your order within the project: lower comes first. */
  sortOrder: z.number().int(),
});
export const milestoneInput = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(2000).nullable().optional(),
  dueOn: dateString.nullable().optional(),
  done: z.boolean().optional(),
});
export const milestonePatch = patchOf(milestoneInput);

export const collection = z.object({
  id,
  projectId: id,
  milestoneId: id.nullable(),
  title: z.string(),
  amountMinor: z.number().int(),
  currency,
  dueOn: dateString.nullable(),
  /** Where it should land / where it landed. */
  accountId: id.nullable(),
  transactionId: id.nullable(),
  collectedAt: timestamp.nullable(),
  /** Your order within the project: lower comes first. The invoice follows it. */
  sortOrder: z.number().int(),
});
export const collectionInput = z.object({
  milestoneId: id.nullable().optional(),
  title: z.string().trim().min(1).max(200),
  amountMinor: projectMoney,
  currency: currency.optional(),
  dueOn: dateString.nullable().optional(),
  accountId: id.nullable().optional(),
});
export const collectionPatch = patchOf(collectionInput);
/** A project's tasks, milestones or payments in your new order. Ids you leave out keep their places among the rest. */
export const projectOrderKinds = ["tasks", "milestones", "collections"] as const;
export const projectOrderInput = z.object({
  kind: z.enum(projectOrderKinds),
  ids: z.array(id).min(1).max(500),
});
/** Collect: the money arrived. Creates an income transaction in the chosen account (default: the collection's), or links one that already exists (an SMS). */
export const collectInput = z.object({
  accountId: id.optional(),
  amountMinor: projectMoney.optional(),
  occurredAt: timestamp.optional(),
  /** Link an income transaction you already have instead of creating one. */
  transactionId: id.optional(),
});

// ---------- Agent: projects, milestones and payments ----------
/** Agents think in pounds, not piastres: amounts here are in major units (15000 or 2500.50). */
const agentMoney = z.number().positive().max(1_000_000_000).transform((n) => Math.round(n * 100));
const agentPayment = z.object({
  title: z.string().trim().min(1).max(200),
  amount: agentMoney,
  dueOn: dateString.nullable().optional(),
  /** Where it should land. Ids come from GET /agent/context. */
  accountId: id.nullable().optional(),
});
const agentMilestone = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(2000).nullable().optional(),
  dueOn: dateString.nullable().optional(),
  /** Payments tied to this milestone: collecting the last one marks it done. */
  payments: z.array(agentPayment).max(30).optional(),
});
/** Milestones and payments to add to a project. */
export const agentPlanInput = z.object({
  milestones: z.array(agentMilestone).max(30).optional(),
  /** Payments not tied to a milestone. */
  payments: z.array(agentPayment).max(30).optional(),
});
/** A new project with its plan. Sending the same name again adds to that project instead of making a copy. */
export const agentProjectInput = agentPlanInput.extend({
  name: z.string().trim().min(1).max(120),
  area: z.enum(E.projectAreas),
  dueOn: dateString.nullable().optional(),
  currency: currency.optional(),
  /** What you expect to spend. */
  budget: agentMoney.optional(),
  /** What the client pays in total. */
  income: agentMoney.optional(),
});

export const task = z.object({
  id,
  projectId: id.nullable(),
  milestoneId: id.nullable(),
  title: z.string(),
  notes: z.string().nullable(),
  status: z.enum(E.taskStatuses),
  priority: z.enum(E.taskPriorities),
  startAt: timestamp.nullable(),
  dueAt: timestamp.nullable(),
  completedAt: timestamp.nullable(),
  /** "Call" button: a phone number to dial and the label on the button. */
  ctaPhone: z.string().nullable(),
  ctaLabel: z.string().nullable(),
  source: z.string(),
  /** Your order within its project (0 for tasks without one): lower comes first. */
  sortOrder: z.number().int(),
});
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{5,20}$/, "Use digits, like +20 100 123 4567");
export const taskInput = z.object({
  projectId: id.nullable().optional(),
  milestoneId: id.nullable().optional(),
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(5000).nullable().optional(),
  status: z.enum(E.taskStatuses).default("todo"),
  priority: z.enum(E.taskPriorities).default("normal"),
  startAt: timestamp.nullable().optional(),
  dueAt: timestamp.nullable().optional(),
  ctaPhone: phone.nullable().optional(),
  ctaLabel: z.string().trim().max(40).nullable().optional(),
});
export const taskPatch = patchOf(taskInput);
/** What an agent sends to plan your day: several tasks at once. */
export const agentTasksInput = z.object({
  tasks: z.array(taskInput).min(1).max(50),
});
/** Open tasks, plus tasks done in the last `doneDays` days (7 by default: the board's "Done this week"). */
export const taskQuery = z.object({
  project: id.optional(),
  doneDays: z.coerce.number().int().min(0).max(365).default(7),
});

// ---------- Learning ----------
export const course = z.object({
  id,
  phase: z.number().int(),
  phaseName: z.string(),
  position: z.number().int(),
  title: z.string(),
  /** Who teaches it: "Andrei Neagoie", "UC San Diego" */
  provider: z.string().nullable(),
  /** Where: "Udemy", "Coursera" */
  platform: z.string().nullable(),
  url: z.string().nullable(),
  /** Estimated length in hours; null when the course page gives none */
  hours: z.number().int().nullable(),
  sectionsDone: z.number().int().nullable(),
  sectionsTotal: z.number().int().nullable(),
  status: z.enum(E.courseStatuses),
  notes: z.string().nullable(),
  minutesLogged: z.number().int(),
});
const courseFields = {
  title: z.string().trim().min(1).max(200),
  provider: z.string().trim().max(200).nullable().optional(),
  platform: z.string().trim().max(100).nullable().optional(),
  status: z.enum(E.courseStatuses).optional(),
  notes: z.string().max(5000).nullable().optional(),
  url: z.url().max(500).nullable().optional(),
  hours: z.number().int().min(1).max(2000).nullable().optional(),
  sectionsDone: z.number().int().min(0).max(1000).nullable().optional(),
  sectionsTotal: z.number().int().min(1).max(1000).nullable().optional(),
};
/** Everything about a course except its history. Moving to another phase puts it last there. */
export const coursePatch = z.object({ ...courseFields, title: courseFields.title.optional(), phase: z.number().int().min(1).max(99).optional() });
export const courseInput = z.object({ ...courseFields, phase: z.number().int().min(1).max(99) });
/** A phase of the plan: a number and a name. It may have no courses yet. */
export const phase = z.object({ phase: z.number().int(), name: z.string(), courseCount: z.number().int() });
/** Without `phase` it takes the next number. */
export const phaseInput = z.object({ name: z.string().trim().min(1).max(100), phase: z.number().int().min(1).max(99).optional() });
export const phasePatch = z.object({ name: z.string().trim().min(1).max(100) });
export const studySession = z.object({ id, courseId: id, minutes: z.number().int(), studiedOn: dateString, note: z.string().nullable() });
export const studySessionInput = z.object({
  courseId: id,
  minutes: z.number().int().min(1).max(24 * 60),
  /** Defaults to today in your timezone */
  studiedOn: dateString.optional(),
  note: z.string().max(500).nullable().optional(),
});
export const studySessionPatch = z.object({
  minutes: z.number().int().min(1).max(24 * 60).optional(),
  studiedOn: dateString.optional(),
  note: z.string().max(500).nullable().optional(),
});
export const studySessionQuery = z.object({ course: id.optional(), limit: z.coerce.number().int().min(1).max(200).default(50) });
export const learningSummary = z.object({
  today: dateString,
  done: z.number().int(),
  total: z.number().int(),
  minutesThisWeek: z.number().int(),
  goalMinutesPerWeek: z.number().int(),
  /** Estimated hours left in courses not done yet (estimate minus time logged) */
  knownHoursLeft: z.number().int(),
  /** Courses not done that have no estimate */
  withoutEstimate: z.number().int(),
  /** The course in progress studied most recently */
  current: z.object({ id, title: z.string(), progress: z.string().nullable() }).nullable(),
});

// ---------- Work days ----------
export const weeklySchedule = z.object({
  /** 0 = Sunday */
  days: z.array(z.number().int().min(0).max(6)).max(7),
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
});
export const job = z.object({
  id,
  name: z.string(),
  kind: z.enum(E.jobKinds),
  color: hexColor.nullable(),
  schedule: weeklySchedule.nullable(),
  active: z.boolean(),
});
export const jobInput = z.object({
  name: z.string().trim().min(1).max(80),
  kind: z.enum(E.jobKinds),
  color: hexColor.nullable().optional(),
  schedule: weeklySchedule.nullable().optional(),
});
export const jobPatch = patchOf(jobInput).extend({ active: z.boolean().optional() });
export const workDay = z.object({ id, jobId: id, day: dateString, status: z.enum(E.workDayStatuses), note: z.string().nullable() });
/** PUT /work-days/:date. status null clears the mark: the day follows the job's schedule again. */
export const workDayInput = z.object({
  jobId: id,
  status: z.enum(E.workDayStatuses).nullable(),
  note: z.string().max(500).nullable().optional(),
});
export const workMonthQuery = z.object({ month: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/).optional() });
export const workJobMonth = z.object({
  job,
  /** Every day of the month with a state: explicit marks, scheduled days up to today as worked, the rest off */
  days: z.record(dateString, z.enum(E.workDayStatuses)),
  /** Days you marked yourself (the rest follow the schedule) */
  marked: z.array(dateString),
  notes: z.record(dateString, z.string()),
  worked: z.number().int(),
  /** Work days in the month: scheduled days minus leave, holidays and days off, plus extra days worked */
  planned: z.number().int(),
  leave: z.array(dateString),
  holidays: z.array(dateString),
  hours: z.number().nullable(),
  /** "6 of 22 days · 1 leave", "4 evenings · 12 h", "3 days · Silver Screen" */
  summary: z.string(),
});
export const workMonth = z.object({ month: dateString, today: dateString, jobs: z.array(workJobMonth) });

// ---------- Reminders and push ----------
export const reminderLinkKinds = ["task", "project", "subscription", "course", "job"] as const;
export const reminder = z.object({
  id,
  title: z.string(),
  notes: z.string().nullable(),
  dueAt: timestamp,
  repeat: z.enum(E.reminderRepeats),
  /** Weekly reminders: the weekdays it repeats on (0 = Sunday). Null = the weekday of dueAt. */
  repeatDays: z.array(z.number().int().min(0).max(6)).nullable(),
  taskId: id.nullable(),
  projectId: id.nullable(),
  subscriptionId: id.nullable(),
  courseId: id.nullable(),
  jobId: id.nullable(),
  /** What it is linked to, worded: { kind: "project", label: "Silver Screen site" } */
  linkedTo: z.object({ kind: z.enum(reminderLinkKinds), id, label: z.string() }).nullable(),
  done: z.boolean(),
  lastSentAt: timestamp.nullable(),
});
const reminderFields = {
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(2000).nullable().optional(),
  dueAt: timestamp,
  repeat: z.enum(E.reminderRepeats).default("none"),
  repeatDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).nullable().optional(),
  taskId: id.nullable().optional(),
  projectId: id.nullable().optional(),
  subscriptionId: id.nullable().optional(),
  courseId: id.nullable().optional(),
  jobId: id.nullable().optional(),
};
const oneLink = (r: Partial<Record<"taskId" | "projectId" | "subscriptionId" | "courseId" | "jobId", string | null>>) =>
  [r.taskId, r.projectId, r.subscriptionId, r.courseId, r.jobId].filter(Boolean).length <= 1;
export const reminderInput = z.object(reminderFields).refine(oneLink, { message: "Link a reminder to one thing at most" });
export const reminderPatch = z
  .object(reminderFields)
  .partial()
  .extend({ done: z.boolean().optional() })
  .refine(oneLink, { message: "Link a reminder to one thing at most" });
export const reminderQuery = z.object({ done: z.enum(["true", "false"]).optional() });
/** Bill and trial alerts made from Subscriptions and bills (sent by the daily cron, 3 days ahead). */
export const autoReminder = z.object({
  kind: z.enum(["bill", "trial"]),
  subscriptionId: id,
  title: z.string(),
  /** Day the push goes out */
  on: dateString,
  /** "690 EGP", "amount varies" */
  detail: z.string(),
});
export const pushTokenInput = z.object({
  /** An Expo push token, or for "web" the browser's PushSubscription as JSON */
  token: z.string().min(1).max(2000),
  platform: z.enum(E.pushPlatforms),
  deviceName: z.string().max(120).optional(),
});

// ---------- Settings ----------
export const apiKey = z.object({
  id,
  name: z.string(),
  /** First characters of the key, to tell keys apart. */
  prefix: z.string(),
  scopes: z.array(z.enum(E.apiKeyScopes)),
  lastUsedAt: timestamp.nullable(),
  revokedAt: timestamp.nullable(),
  createdAt: timestamp,
});
export const apiKeyInput = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.enum(E.apiKeyScopes)).min(1),
});
/** Returned once, when the key is created. */
export const apiKeyCreated = apiKey.extend({ secret: z.string() });

export const settings = z.object({
  baseCurrency: currency,
  timezone: z.string(),
  expectedMonthlyIncomeMinor: minor,
  notifications: z.record(z.enum(E.notificationModules), z.boolean()),
  studyGoalMinutesPerWeek: z.number().int().min(0).max(100 * 60),
  /** Your name on invoices, and how to pay you */
  invoiceName: z.string().nullable(),
  invoiceDetails: z.string().nullable(),
  /** A link the client opens to pay: an InstaPay link or a payment page */
  invoicePaymentLink: z.string().nullable(),
});
/** Any subset; notifications too: { notifications: { money: false } } changes only that module. */
export const settingsPatch = settings.omit({ notifications: true, invoiceName: true, invoiceDetails: true, invoicePaymentLink: true }).partial().extend({
  invoiceName: z.string().trim().max(120).nullable().optional(),
  invoiceDetails: z.string().trim().max(1000).nullable().optional(),
  invoicePaymentLink: z
    .string()
    .trim()
    .max(500)
    .refine((v) => /^https:\/\/[^\s]+$/i.test(v), "Use a link that starts with https://")
    .nullable()
    .optional(),
  notifications: z.partialRecord(z.enum(E.notificationModules), z.boolean()).optional(),
});

/** Units of the base currency (EGP) for 1 unit of `currency`, as of `day`. */
export const exchangeRate = z.object({
  currency,
  rateToBase: z.number().positive(),
  day: dateString,
  /** "open.er-api.com" (daily cron) or "manual" (set in Settings) */
  source: z.string().nullable(),
});
export const exchangeRateInput = z.object({ rateToBase: z.number().positive().max(1_000_000) });

// ---------- Overview (GET /dashboard) ----------
const tone = z.enum(["nile", "brass", "coral", "lapis"]);

/** A row in the "Today" list, already worded for display. */
export const agendaItem = z.object({
  kind: z.enum(["work", "reminder", "bill"]),
  id: id.nullable(),
  title: z.string(),
  /** "9:00 to 17:00 · day 6 of 22", "Reminder at 15:00", "Due in 3 days · 690 EGP" */
  detail: z.string(),
  tone,
});

export const dashboardTask = z.object({
  id,
  title: z.string(),
  /** "Freelance · due 15:00", "Out Of The Box · overdue since Monday" */
  meta: z.string(),
  overdue: z.boolean(),
  done: z.boolean(),
  /** Belongs to a project (its tasks are listed apart from the daily ones) */
  isProject: z.boolean(),
  ctaPhone: z.string().nullable(),
  ctaLabel: z.string().nullable(),
});

export const dashboard = z.object({
  today: dateString,
  /** Hour of day in your timezone, for "Good morning" */
  hour: z.number().int(),
  allowance: safeToSpend,
  money: z.object({
    currency,
    spentMinor: minor,
    spendableMinor: minor,
    savingRatePercent: z.number().int(),
    topCategories: z.array(categorySpend),
  }),
  reviewCount: z.number().int(),
  newMessages: z.object({ count: z.number().int(), latest: z.array(contactMessage) }),
  agenda: z.array(agendaItem),
  tasksToday: z.array(dashboardTask),
  learning: z.object({
    done: z.number().int(),
    total: z.number().int(),
    minutesThisWeek: z.number().int(),
    phases: z.array(z.object({ phase: z.number().int(), name: z.string(), done: z.number().int(), total: z.number().int(), started: z.boolean() })),
    /** Course in progress, for "Now: ..." */
    current: z.object({ id, title: z.string(), notes: z.string().nullable() }).nullable(),
  }),
  savingsGoals: z.array(savingsGoal),
});

// ---------- Inferred types ----------
export type Bank = z.infer<typeof bank>;
export type BankInput = z.input<typeof bankInput>;
export type Account = z.infer<typeof account>;
export type AccountInput = z.input<typeof accountInput>;
export type Category = z.infer<typeof category>;
export type CategoryInput = z.input<typeof categoryInput>;
export type Transaction = z.infer<typeof transaction>;
export type SettledExpense = z.infer<typeof settledExpense>;
export type OwedPayback = z.infer<typeof owedPayback>;
export type OwedItem = z.infer<typeof owedItem>;
export type SplitShare = z.infer<typeof splitShare>;
export type SplitInput = z.input<typeof splitInput>;
export type OwedOverview = z.infer<typeof owedOverview>;
export type OwedInput = z.input<typeof owedInput>;
export type OwedClose = z.input<typeof owedClose>;
export type OwedPaybackInput = z.input<typeof owedPaybackInput>;
export type DebtMove = z.infer<typeof debtMove>;
export type Debt = z.infer<typeof debt>;
export type DebtOverview = z.infer<typeof debtOverview>;
export type DebtInput = z.input<typeof debtInput>;
export type DebtPatch = z.input<typeof debtPatch>;
export type DebtMoveInput = z.input<typeof debtMoveInput>;
export type DebtLinkInput = z.input<typeof debtLinkInput>;
export type OwedLinkInput = z.input<typeof owedLinkInput>;
export type TransactionInput = z.input<typeof transactionInput>;
export type TransactionPatch = z.input<typeof transactionPatch>;
export type TransactionQuery = z.input<typeof transactionQuery>;
export type QuickExpenseInput = z.input<typeof quickExpenseInput>;
export type StatementQuery = z.input<typeof statementQuery>;
export type StatementFormat = (typeof statementFormats)[number];
export type StatementLink = z.infer<typeof statementLink>;
export type Budget = z.infer<typeof budget>;
export type MoneySummary = z.infer<typeof moneySummary>;
export type CategorySpend = z.infer<typeof categorySpend>;
export type SafeToSpend = z.infer<typeof safeToSpend>;
export type AccountPatch = z.input<typeof accountPatch>;
export type CategoryPatch = z.input<typeof categoryPatch>;
export type SavingsGoalPatch = z.input<typeof savingsGoalPatch>;
export type BudgetInput = z.input<typeof budgetInput>;
export type SavingsGoal = z.infer<typeof savingsGoal>;
export type SavingsGoalInput = z.input<typeof savingsGoalInput>;
export type Subscription = z.infer<typeof subscription>;
export type SubscriptionInput = z.input<typeof subscriptionInput>;
export type SubscriptionPatch = z.input<typeof subscriptionPatch>;
export type SubscriptionPayment = z.infer<typeof subscriptionPayment>;
export type MarkPaidInput = z.input<typeof markPaidInput>;
export type SubscriptionQuery = z.input<typeof subscriptionQuery>;
export type SubscriptionDue = z.infer<typeof subscriptionDue>;
export type SubscriptionsOverview = z.infer<typeof subscriptionsOverview>;
export type SmsIngestInput = z.input<typeof smsIngestInput>;
export type SmsIngestResult = z.infer<typeof smsIngestResult>;
export type SmsMessage = z.infer<typeof smsMessage>;
export type ReviewAction = z.input<typeof reviewAction>;
export type DuplicateCheck = z.input<typeof duplicateCheck>;
export type DuplicatePair = z.infer<typeof duplicatePair>;
export type DuplicateDismiss = z.input<typeof duplicateDismiss>;
export type TransactionSnapshot = z.infer<typeof transactionSnapshot>;
export type TransactionChange = z.infer<typeof transactionChange>;
export type UndoResult = z.infer<typeof undoResult>;
export type ReconcileCheckInput = z.input<typeof reconcileCheckInput>;
export type ReconcileInput = z.input<typeof reconcileInput>;
export type ReconcileCauseItem = z.infer<typeof reconcileCause>;
export type ReconcileCheck = z.infer<typeof reconcileCheck>;
export type ReconcileResult = z.infer<typeof reconcileResult>;
export type ParserRule = z.infer<typeof parserRule>;
export type ParserRuleInput = z.input<typeof parserRuleInput>;
export type ParserRulePatch = z.input<typeof parserRulePatch>;
export type BankPatch = z.input<typeof bankPatch>;
export type ContactInput = z.input<typeof contactInput>;
export type ContactMessage = z.infer<typeof contactMessage>;
export type MessagePatch = z.input<typeof messagePatch>;
export type ConvertMessageInput = z.input<typeof convertMessageInput>;
export type ContactSite = z.infer<typeof contactSite>;
export type ContactSiteInput = z.input<typeof contactSiteInput>;
export type ContactSitePatch = z.input<typeof contactSitePatch>;
export type MessageQuery = z.input<typeof messageQuery>;
export type MessageView = (typeof messageViews)[number];
export type MessageCounts = z.infer<typeof messageCounts>;
export type Project = z.infer<typeof project>;
export type ProjectInput = z.input<typeof projectInput>;
export type AgentPlanInput = z.input<typeof agentPlanInput>;
export type AgentProjectInput = z.input<typeof agentProjectInput>;
export type ProjectPatch = z.input<typeof projectPatch>;
export type TaskQuery = z.input<typeof taskQuery>;
export type StudySessionQuery = z.input<typeof studySessionQuery>;
export type LearningSummary = z.infer<typeof learningSummary>;
export type JobPatch = z.input<typeof jobPatch>;
export type WorkJobMonth = z.infer<typeof workJobMonth>;
export type WorkMonth = z.infer<typeof workMonth>;
export type ReminderPatch = z.input<typeof reminderPatch>;
export type ReminderQuery = z.input<typeof reminderQuery>;
export type ReminderLinkKind = (typeof reminderLinkKinds)[number];
export type AutoReminder = z.infer<typeof autoReminder>;
export type Milestone = z.infer<typeof milestone>;
export type MilestoneInput = z.input<typeof milestoneInput>;
export type MilestonePatch = z.input<typeof milestonePatch>;
export type Collection = z.infer<typeof collection>;
export type CollectionInput = z.input<typeof collectionInput>;
export type CollectionPatch = z.input<typeof collectionPatch>;
export type ProjectOrderKind = (typeof projectOrderKinds)[number];
export type ProjectOrderInput = z.input<typeof projectOrderInput>;
export type CollectInput = z.input<typeof collectInput>;
export type AgentTasksInput = z.input<typeof agentTasksInput>;
export type Task = z.infer<typeof task>;
export type TaskInput = z.input<typeof taskInput>;
export type TaskPatch = z.input<typeof taskPatch>;
export type Course = z.infer<typeof course>;
export type CoursePatch = z.input<typeof coursePatch>;
export type CourseInput = z.input<typeof courseInput>;
export type Phase = z.infer<typeof phase>;
export type PhaseInput = z.input<typeof phaseInput>;
export type PhasePatch = z.input<typeof phasePatch>;
export type StudySessionPatch = z.input<typeof studySessionPatch>;
export type StudySession = z.infer<typeof studySession>;
export type StudySessionInput = z.input<typeof studySessionInput>;
export type Job = z.infer<typeof job>;
export type JobInput = z.input<typeof jobInput>;
export type WorkDay = z.infer<typeof workDay>;
export type WorkDayInput = z.input<typeof workDayInput>;
export type Reminder = z.infer<typeof reminder>;
export type ReminderInput = z.input<typeof reminderInput>;
export type PushTokenInput = z.input<typeof pushTokenInput>;
export type ApiKey = z.infer<typeof apiKey>;
export type ApiKeyInput = z.input<typeof apiKeyInput>;
export type ApiKeyCreated = z.infer<typeof apiKeyCreated>;
export type Settings = z.infer<typeof settings>;
export type SettingsPatch = z.input<typeof settingsPatch>;
export type ExchangeRate = z.infer<typeof exchangeRate>;
export type ExchangeRateInput = z.input<typeof exchangeRateInput>;
export type Dashboard = z.infer<typeof dashboard>;
export type AgendaItem = z.infer<typeof agendaItem>;
export type DashboardTask = z.infer<typeof dashboardTask>;
export type List<T> = { items: T[]; nextCursor: string | null };
