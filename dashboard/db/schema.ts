/**
 * Database schema (Postgres on Neon, Drizzle ORM).
 * Money: integer minor units (bigint, read as JS number) + currency code.
 * Enum values come from @life/domain so the API, the apps and the database agree.
 */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import * as E from "@life/domain";

// ---------- Enums ----------
export const accountKind = pgEnum("account_kind", E.accountKinds);
export const direction = pgEnum("direction", E.directions);
export const owedClosure = pgEnum("owed_closure", E.owedClosures);
export const transactionSource = pgEnum("transaction_source", E.transactionSources);
export const categoryKind = pgEnum("category_kind", E.categoryKinds);
export const subscriptionKind = pgEnum("subscription_kind", E.subscriptionKinds);
export const billingCycle = pgEnum("billing_cycle", E.billingCycles);
export const subscriptionStatus = pgEnum("subscription_status", E.subscriptionStatuses);
export const smsStatus = pgEnum("sms_status", E.smsStatuses);
export const messageStatus = pgEnum("message_status", E.messageStatuses);
export const projectArea = pgEnum("project_area", E.projectAreas);
export const projectStatus = pgEnum("project_status", E.projectStatuses);
export const taskStatus = pgEnum("task_status", E.taskStatuses);
export const taskPriority = pgEnum("task_priority", E.taskPriorities);
export const courseStatus = pgEnum("course_status", E.courseStatuses);
export const workDayStatus = pgEnum("work_day_status", E.workDayStatuses);
export const jobKind = pgEnum("job_kind", E.jobKinds);
export const reminderRepeat = pgEnum("reminder_repeat", E.reminderRepeats);
export const pushPlatform = pgEnum("push_platform", E.pushPlatforms);
export const parserRuleAction = pgEnum("parser_rule_action", E.parserRuleActions);
export const changeAction = pgEnum("change_action", E.changeActions);
export const changeSource = pgEnum("change_source", E.changeSources);

// ---------- Helpers ----------
const pk = () => uuid("id").primaryKey().defaultRandom();
const money = (name: string) => bigint(name, { mode: "number" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------- Settings (single row, id = 1) ----------
export const settings = pgTable("settings", {
  id: smallint("id").primaryKey().default(1),
  baseCurrency: text("base_currency").notNull().default("EGP"),
  timezone: text("timezone").notNull().default("Africa/Cairo"),
  expectedMonthlyIncomeMinor: money("expected_monthly_income_minor").notNull().default(0),
  /** { money: true, subscriptions: true, ... } */
  notifications: jsonb("notifications").$type<Partial<Record<E.NotificationModule, boolean>>>().notNull().default({}),
  /** Learning goal: 6 hours a week */
  studyGoalMinutesPerWeek: integer("study_goal_minutes_per_week").notNull().default(360),
  /** Your name on invoices, and how to pay you (account, IBAN, notes). */
  invoiceName: text("invoice_name"),
  invoiceDetails: text("invoice_details"),
  /** A link the client opens to pay you (an InstaPay link, a payment page). https only. */
  invoicePaymentLink: text("invoice_payment_link"),
  updatedAt: updatedAt(),
});

// ---------- Banks and accounts ----------
export const banks = pgTable("banks", {
  id: pk(),
  name: text("name").notNull(),
  logoUrl: text("logo_url"),
  color: text("color"),
  /** SMS sender names, e.g. ["CIB", "CIBEG"] */
  smsSenders: text("sms_senders").array().notNull().default(sql`'{}'::text[]`),
  createdAt: createdAt(),
});

export const accounts = pgTable(
  "accounts",
  {
    id: pk(),
    bankId: uuid("bank_id").references(() => banks.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    kind: accountKind("kind").notNull(),
    /** AES-256-GCM ciphertext (lib/crypto.ts). Never returned by the API. */
    numberEncrypted: text("number_encrypted"),
    last4: text("last4"),
    /** Last 4 digits of the debit/credit card, when it differs from the account number (card SMS carry these). */
    cardLast4: text("card_last4"),
    currency: text("currency").notNull().default("EGP"),
    openingBalanceMinor: money("opening_balance_minor").notNull().default(0),
    /** Money that comes into this account counts as "saved" in the monthly report, and money that leaves it comes off. */
    isSavings: boolean("is_savings").notNull().default(false),
    archived: boolean("archived").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("accounts_bank_idx").on(t.bankId), index("accounts_last4_idx").on(t.last4), index("accounts_card_last4_idx").on(t.cardLast4)],
);

/**
 * Every change to an account's opening balance, with when it happened: setting it when you add the account,
 * editing it, or a bank message lining the balance up. For a savings account, the change counts as saved in
 * that month, once.
 */
export const accountOpeningChanges = pgTable(
  "account_opening_changes",
  {
    id: pk(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    /** New opening balance minus the old one, in the account's currency */
    deltaMinor: money("delta_minor").notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_opening_changes_account_idx").on(t.accountId, t.changedAt)],
);

// ---------- Money ----------
export const categories = pgTable("categories", {
  id: pk(),
  name: text("name").notNull(),
  kind: categoryKind("kind").notNull().default("expense"),
  color: text("color"),
  icon: text("icon"),
  isFixed: boolean("is_fixed").notNull().default(false),
  /** Income categories only: money in with this category pays you back for an expense, and can point at it. */
  settlesExpenses: boolean("settles_expenses").notNull().default(false),
  archived: boolean("archived").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});

export const transactions = pgTable(
  "transactions",
  {
    id: pk(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    direction: direction("direction").notNull(),
    amountMinor: money("amount_minor").notNull(),
    currency: text("currency").notNull(),
    baseAmountMinor: money("base_amount_minor").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    merchant: text("merchant"),
    note: text("note"),
    source: transactionSource("source").notNull().default("manual"),
    transferAccountId: uuid("transfer_account_id").references(() => accounts.id, { onDelete: "set null" }),
    smsMessageId: uuid("sms_message_id"),
    /** The project an expense belongs to (counts against its budget). */
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    /**
     * Money moved into a savings account counts as saved, and money moved out of one comes off what you saved.
     * Off: this money passes through the savings account without counting (it was never savings).
     * Ignored for transactions that don't cross into or out of a savings account.
     */
    countsAsSavings: boolean("counts_as_savings").notNull().default(true),
    /**
     * Income in a category that settles expenses: the expense it pays you back for. Several incomes can point
     * at one expense (paid back in parts). Cleared when the expense is deleted.
     */
    settlesTransactionId: uuid("settles_transaction_id").references((): AnyPgColumn => transactions.id, { onDelete: "set null" }),
    /**
     * A fee recorded for another transaction: another bank's ATM fee for a cash withdrawal. Kept in step with
     * that withdrawal (same account and time, deleted and restored with it).
     */
    feeForTransactionId: uuid("fee_for_transaction_id").references((): AnyPgColumn => transactions.id, { onDelete: "set null" }),
    /**
     * A balance adjustment from counting an account (cash check): it lines the balance up with what you counted.
     * It moves the balance only: never income, spending or saved, and never a duplicate.
     */
    isAdjustment: boolean("is_adjustment").notNull().default(false),
    /**
     * Money you borrowed (in) or paid back (out) on a loan. It moves the balance only: never income, spending
     * or saved. Cleared if the loan is removed.
     */
    debtId: uuid("debt_id").references((): AnyPgColumn => debts.id, { onDelete: "set null" }),
    /**
     * The part of this transaction that the loan (debt_id) or the expense it settles (settles_transaction_id)
     * covers, in its own currency, when that is less than all of it: an InstaPay of 2,000 of which 1,500 paid back
     * a loan. The rest counts as it would without the link. Null: all of it.
     */
    linkAmountMinor: money("link_amount_minor"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("transactions_project_idx").on(t.projectId),
    index("transactions_debt_idx").on(t.debtId),
    index("transactions_occurred_idx").on(t.occurredAt),
    index("transactions_account_idx").on(t.accountId, t.occurredAt),
    index("transactions_category_idx").on(t.categoryId, t.occurredAt),
    index("transactions_settles_idx").on(t.settlesTransactionId),
    index("transactions_fee_for_idx").on(t.feeForTransactionId),
  ],
);

/**
 * An expense you paid for someone else: who owes you and how much of it (in the expense's currency). What came
 * back is the incomes that settle the expense. One row per expense. No foreign key, like the history: a deleted
 * expense restored from its history (same id) gets its row back; while it is deleted the row is not listed.
 */
export const owedExpenses = pgTable(
  "owed_expenses",
  {
    id: pk(),
    expenseId: uuid("expense_id").notNull(),
    owedBy: text("owed_by").notNull(),
    amountMinor: money("amount_minor").notNull(),
    /** Closed by hand: settled outside the app, or forgiven. Null while it counts what comes back. */
    closed: owedClosure("closed"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("owed_expenses_expense_idx").on(t.expenseId)],
);

/**
 * A bill you paid and split between people, you included: one row for each other person, with their share (in the
 * expense's currency). Your share is the expense less these. The expense's Owed to me row holds their names and the
 * sum of their shares. No foreign key, like owed_expenses.
 */
export const expenseSplitShares = pgTable(
  "expense_split_shares",
  {
    id: pk(),
    expenseId: uuid("expense_id").notNull(),
    name: text("name").notNull(),
    shareMinor: money("share_minor").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("expense_split_shares_expense_idx").on(t.expenseId, t.position)],
);

/**
 * Which person in a split bill a pay-back came from: the income (settling the expense) and the share it pays.
 * Kept when the income is deleted, so restoring it brings the person back too.
 */
export const expenseSplitPaybacks = pgTable(
  "expense_split_paybacks",
  {
    transactionId: uuid("transaction_id").primaryKey(),
    shareId: uuid("share_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("expense_split_paybacks_share_idx").on(t.shareId)],
);

/**
 * One transfer that paid back several expenses (Owed to me): money in already pays back one expense through its own
 * link (settles_transaction_id), and each row here puts another part of it on another expense, maybe one person of
 * a split bill (share_id). No foreign keys, like the split tables: rows go when either transaction is deleted, and
 * come back with it (kept in its history).
 */
export const paybackAllocations = pgTable(
  "payback_allocations",
  {
    id: pk(),
    transactionId: uuid("transaction_id").notNull(),
    expenseId: uuid("expense_id").notNull(),
    amountMinor: money("amount_minor").notNull(),
    shareId: uuid("share_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("payback_allocations_pair_idx").on(t.transactionId, t.expenseId), index("payback_allocations_expense_idx").on(t.expenseId)],
);

/**
 * Money you borrowed from someone (I owe). What you borrowed and paid back are the transactions pointing at it
 * (debt_id): in = borrowed into an account, out = paid back from one, all in the loan's currency.
 */
export const debts = pgTable("debts", {
  id: pk(),
  lender: text("lender").notNull(),
  note: text("note"),
  currency: text("currency").notNull(),
  /** Closed by hand: settled outside the app, or forgiven by the lender. Null while it counts what you pay back. */
  closed: owedClosure("closed"),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** A transaction row as stored in its history (jsonb): every column but id and updated_at, timestamps as ISO strings. */
export type TransactionSnapshot = E.TransactionSnapshot;

/**
 * Every add, edit, delete and restore of a transaction, from any path (dashboard, app, bank messages, review
 * inbox, Claude, automatic links), with the row before and after. No foreign key to the transaction: the
 * history of a deleted transaction stays, and is how it is restored.
 */
export const transactionChanges = pgTable(
  "transaction_changes",
  {
    id: pk(),
    /** Order of changes (timestamps can tie) */
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
    transactionId: uuid("transaction_id").notNull(),
    action: changeAction("action").notNull(),
    source: changeSource("source").notNull(),
    before: jsonb("before").$type<TransactionSnapshot>(),
    after: jsonb("after").$type<TransactionSnapshot>(),
    /**
     * A delete: rows that pointed at the transaction and lost the link when it went (incomes that settled it,
     * its bank message, subscription payment, project payment), so a restore can link them again.
     */
    links: jsonb("links").$type<TransactionLinks>(),
    /** The change this one undid */
    undoOf: uuid("undo_of"),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("transaction_changes_tx_idx").on(t.transactionId, t.seq), index("transaction_changes_deleted_idx").on(t.action, t.changedAt)],
);
export interface TransactionLinks {
  settledBy?: string[];
  /** Fees recorded with it (another bank's ATM fee), deleted with it and restored with it */
  feeIds?: string[];
  smsMessageIds?: string[];
  subscriptionPaymentIds?: string[];
  collectionIds?: string[];
  /** Parts of one transfer that paid back other expenses (payback_allocations), as they were */
  allocations?: { transactionId: string; expenseId: string; amountMinor: number; shareId: string | null }[];
}

/** Pairs you said are not duplicates (or saved anyway after the warning): not flagged again. a < b. */
export const duplicateDismissals = pgTable(
  "duplicate_dismissals",
  {
    a: uuid("a")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    b: uuid("b")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.a, t.b] })],
);

export const budgets = pgTable(
  "budgets",
  {
    id: pk(),
    /** First day of the month */
    month: date("month").notNull(),
    /** null = total spending budget for the month */
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "cascade" }),
    amountMinor: money("amount_minor").notNull(),
  },
  (t) => [unique("budgets_month_category_uq").on(t.month, t.categoryId).nullsNotDistinct()],
);

export const savingsGoals = pgTable("savings_goals", {
  id: pk(),
  name: text("name").notNull(),
  targetMinor: money("target_minor").notNull(),
  savedMinor: money("saved_minor").notNull().default(0),
  monthlyMinor: money("monthly_minor").notNull().default(0),
  currency: text("currency").notNull().default("EGP"),
  targetDate: date("target_date"),
  archived: boolean("archived").notNull().default(false),
  createdAt: createdAt(),
});

export const exchangeRates = pgTable(
  "exchange_rates",
  {
    currency: text("currency").notNull(),
    day: date("day").notNull(),
    /** Units of base currency for 1 unit of `currency`. */
    rateToBase: numeric("rate_to_base", { precision: 18, scale: 8 }).notNull(),
    source: text("source"),
  },
  (t) => [primaryKey({ columns: [t.currency, t.day] })],
);

// ---------- Subscriptions and bills ----------
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: pk(),
    name: text("name").notNull(),
    kind: subscriptionKind("kind").notNull(),
    amountMinor: money("amount_minor").notNull(),
    currency: text("currency").notNull().default("EGP"),
    cycle: billingCycle("cycle").notNull().default("monthly"),
    nextDueOn: date("next_due_on").notNull(),
    accountId: uuid("account_id").references(() => accounts.id, { onDelete: "set null" }),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    logoUrl: text("logo_url"),
    merchantMatch: text("merchant_match"),
    trialEndsOn: date("trial_ends_on"),
    status: subscriptionStatus("status").notNull().default("active"),
    /** Bills like electricity: any amount from the merchant counts; amount_minor is the last one charged. */
    amountVaries: boolean("amount_varies").notNull().default(false),
    /** Day of month the item is due on (31 stays 31 after a short month). */
    anchorDay: smallint("anchor_day"),
    /** What the last charge was, when it differed from amount_minor (price change). */
    lastChargedMinor: money("last_charged_minor"),
    /** The due date / trial end the 3-day push was already sent for (sent once each). */
    dueAlertFor: date("due_alert_for"),
    trialAlertFor: date("trial_alert_for"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("subscriptions_due_idx").on(t.status, t.nextDueOn)],
);

export const subscriptionPayments = pgTable(
  "subscription_payments",
  {
    id: pk(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "set null" }),
    amountMinor: money("amount_minor").notNull(),
    currency: text("currency").notNull().default("EGP"),
    paidOn: date("paid_on").notNull(),
    /** The due date this payment covered; undoing the payment moves the item back to it. */
    dueOn: date("due_on"),
    /** Marked automatically from a bank SMS transaction. */
    matched: boolean("matched").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("subscription_payments_sub_idx").on(t.subscriptionId, t.paidOn), uniqueIndex("subscription_payments_tx_uq").on(t.transactionId)],
);

// ---------- Bank SMS ----------
export const parserRules = pgTable(
  "parser_rules",
  {
    id: pk(),
    bankId: uuid("bank_id")
      .notNull()
      .references(() => banks.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    pattern: text("pattern").notNull(),
    action: parserRuleAction("action").notNull(),
    priority: integer("priority").notNull().default(100),
    enabled: boolean("enabled").notNull().default(true),
    sample: text("sample"),
    matchCount: integer("match_count").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("parser_rules_bank_idx").on(t.bankId, t.priority)],
);

export type SmsSuggestion = {
  direction?: E.Direction;
  amountMinor?: number;
  currency?: string;
  merchant?: string;
  last4?: string;
  balanceMinor?: number;
  accountId?: string;
  categoryId?: string;
  from?: "rule" | "guess";
  reason?: string;
  /** A cash withdrawal at another bank's ATM (the 5 EGP fee goes with it) */
  atmFee?: boolean;
};

export const smsMessages = pgTable(
  "sms_messages",
  {
    id: pk(),
    sender: text("sender").notNull(),
    body: text("body").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    /** sha256(sender + body + received minute): blocks the Shortcut sending the same SMS twice. */
    dedupeHash: text("dedupe_hash").notNull(),
    status: smsStatus("status").notNull(),
    bankId: uuid("bank_id").references(() => banks.id, { onDelete: "set null" }),
    ruleId: uuid("rule_id").references(() => parserRules.id, { onDelete: "set null" }),
    transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "set null" }),
    suggestion: jsonb("suggestion").$type<SmsSuggestion>(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("sms_messages_dedupe_uq").on(t.dedupeHash), index("sms_messages_status_idx").on(t.status, t.receivedAt)],
);

// ---------- Portfolio messages ----------
export const contactSites = pgTable("contact_sites", {
  id: pk(),
  domain: text("domain").notNull().unique(),
  name: text("name").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: createdAt(),
});

export const projects = pgTable("projects", {
  id: pk(),
  name: text("name").notNull(),
  area: projectArea("area").notNull(),
  status: projectStatus("status").notNull().default("active"),
  dueOn: date("due_on"),
  /** What the project may cost you, and what it pays, in `currency`. */
  budgetMinor: money("budget_minor"),
  incomeMinor: money("income_minor"),
  currency: text("currency").notNull().default("EGP"),
  /** The secret in the client's read-only link (/p/<token>); null = not shared. */
  shareToken: text("share_token").unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** A stage of a project's delivery. */
export const milestones = pgTable(
  "milestones",
  {
    id: pk(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    notes: text("notes"),
    dueOn: date("due_on"),
    done: boolean("done").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("milestones_project_idx").on(t.projectId, t.sortOrder)],
);

/** A payment you expect from a project, optionally tied to a milestone. Collected = it landed as an income transaction. */
export const collections = pgTable(
  "collections",
  {
    id: pk(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    milestoneId: uuid("milestone_id").references(() => milestones.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    amountMinor: money("amount_minor").notNull(),
    currency: text("currency").notNull().default("EGP"),
    dueOn: date("due_on"),
    /** Where the money should land (you can change it when you collect). */
    accountId: uuid("account_id").references(() => accounts.id, { onDelete: "set null" }),
    transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "set null" }),
    collectedAt: timestamp("collected_at", { withTimezone: true }),
    /** Your order within the project (drag and drop); the invoice lists payments in it. */
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("collections_project_idx").on(t.projectId, t.dueOn), index("collections_project_order_idx").on(t.projectId, t.sortOrder)],
);

export const contactMessages = pgTable(
  "contact_messages",
  {
    id: pk(),
    siteId: uuid("site_id").references(() => contactSites.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    company: text("company"),
    projectType: text("project_type"),
    budget: text("budget"),
    body: text("body").notNull(),
    /** Page the form was sent from, e.g. "/contact" */
    page: text("page"),
    status: messageStatus("status").notNull().default("new"),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    /** sha256 of the sender IP, for rate limiting and spam review. */
    ipHash: text("ip_hash"),
    createdAt: createdAt(),
  },
  (t) => [index("contact_messages_status_idx").on(t.status, t.createdAt)],
);

/** Fixed-window counters for the public contact endpoint. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});

// ---------- Tasks ----------
export const tasks = pgTable(
  "tasks",
  {
    id: pk(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    notes: text("notes"),
    status: taskStatus("status").notNull().default("todo"),
    priority: taskPriority("priority").notNull().default("normal"),
    dueAt: timestamp("due_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    sortOrder: integer("sort_order").notNull().default(0),
    /** When to start it (the due date is the deadline). */
    startAt: timestamp("start_at", { withTimezone: true }),
    milestoneId: uuid("milestone_id").references(() => milestones.id, { onDelete: "set null" }),
    /** A "Call" button on the task: the number to dial and what the button says. */
    ctaPhone: text("cta_phone"),
    ctaLabel: text("cta_label"),
    /** "agent" for tasks an API key created. */
    source: text("source").notNull().default("manual"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("tasks_status_due_idx").on(t.status, t.dueAt), index("tasks_project_idx").on(t.projectId, t.sortOrder)],
);

// ---------- Learning ----------
/** A phase of the learning plan. It can exist before it has a course; courses refer to it by number. */
export const coursePhases = pgTable("course_phases", {
  phase: smallint("phase").primaryKey(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const courses = pgTable(
  "courses",
  {
    id: pk(),
    phase: smallint("phase").notNull(),
    phaseName: text("phase_name").notNull(),
    position: smallint("position").notNull(),
    title: text("title").notNull(),
    /** Who teaches it: "Andrei Neagoie", "UC San Diego" */
    provider: text("provider"),
    /** Where: "Udemy", "Coursera" */
    platform: text("platform"),
    url: text("url"),
    /** Estimated length; null when the course gives none */
    hours: smallint("hours"),
    sectionsDone: smallint("sections_done"),
    sectionsTotal: smallint("sections_total"),
    status: courseStatus("status").notNull().default("not_started"),
    notes: text("notes"),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("courses_phase_position_uq").on(t.phase, t.position)],
);

export const studySessions = pgTable(
  "study_sessions",
  {
    id: pk(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    minutes: integer("minutes").notNull(),
    studiedOn: date("studied_on").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("study_sessions_day_idx").on(t.studiedOn)],
);

// ---------- Work days ----------
export type WeeklySchedule = { days: number[]; start: string; end: string };

export const jobs = pgTable("jobs", {
  id: pk(),
  name: text("name").notNull(),
  kind: jobKind("kind").notNull(),
  color: text("color"),
  schedule: jsonb("schedule").$type<WeeklySchedule>(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const workDays = pgTable(
  "work_days",
  {
    id: pk(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    status: workDayStatus("status").notNull(),
    note: text("note"),
  },
  (t) => [uniqueIndex("work_days_job_day_uq").on(t.jobId, t.day)],
);

// ---------- Reminders and push ----------
export const reminders = pgTable(
  "reminders",
  {
    id: pk(),
    title: text("title").notNull(),
    notes: text("notes"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    repeat: reminderRepeat("repeat").notNull().default("none"),
    /** Weekly: the weekdays it repeats on (0 = Sunday); null = the weekday of due_at */
    repeatDays: smallint("repeat_days").array(),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    jobId: uuid("job_id").references(() => jobs.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id, { onDelete: "cascade" }),
    courseId: uuid("course_id").references(() => courses.id, { onDelete: "cascade" }),
    done: boolean("done").notNull().default(false),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("reminders_due_idx").on(t.done, t.dueAt)],
);

export const pushTokens = pgTable("push_tokens", {
  token: text("token").primaryKey(),
  platform: pushPlatform("platform").notNull(),
  deviceName: text("device_name"),
  createdAt: createdAt(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- API keys (Apple Shortcuts) ----------
export const apiKeys = pgTable("api_keys", {
  id: pk(),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  /** sha256 of the full key; the key itself is shown once and never stored. */
  hash: text("hash").notNull().unique(),
  scopes: text("scopes").array().$type<E.ApiKeyScope[]>().notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: createdAt(),
});
