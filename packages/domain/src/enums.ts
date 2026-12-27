/**
 * Enum values shared by the database (Drizzle pgEnum), the API (Zod) and both apps.
 * Change them here only.
 */

export const accountKinds = ["bank", "card", "cash", "wallet"] as const;
export type AccountKind = (typeof accountKinds)[number];

/** out = money spent, in = money received, transfer = between your own accounts */
export const directions = ["out", "in", "transfer"] as const;
export type Direction = (typeof directions)[number];

export const transactionSources = ["manual", "sms", "shortcut", "import"] as const;
export type TransactionSource = (typeof transactionSources)[number];

/** Who made a change to a transaction, for its history. */
/**
 * Money someone owes you for an expense you paid for them. open: still owed; paid: what came back covers it;
 * settled: you marked it settled by hand (paid outside the app); forgiven: you let it go.
 */
export const owedStatuses = ["open", "paid", "settled", "forgiven"] as const;
export type OwedStatus = (typeof owedStatuses)[number];
/** How you closed it by hand. */
export const owedClosures = ["settled", "forgiven"] as const;
export type OwedClosure = (typeof owedClosures)[number];

/**
 * Money you borrowed. open: still owe some of it; repaid: what you paid back covers it; settled: you marked it
 * settled by hand (paid outside the app); forgiven: the lender let it go. Closed by hand uses owedClosures.
 */
export const debtStatuses = ["open", "repaid", "settled", "forgiven"] as const;
export type DebtStatus = (typeof debtStatuses)[number];

export const changeSources = ["dashboard", "app", "shortcut", "sms", "review", "connector", "system"] as const;
export type ChangeSource = (typeof changeSources)[number];

/** What a change in a transaction's history did. restore = a deleted transaction brought back. */
export const changeActions = ["create", "update", "delete", "restore"] as const;
export type ChangeAction = (typeof changeActions)[number];

export const categoryKinds = ["expense", "income"] as const;
export type CategoryKind = (typeof categoryKinds)[number];

export const subscriptionKinds = ["subscription", "bill"] as const;
export type SubscriptionKind = (typeof subscriptionKinds)[number];

export const billingCycles = ["monthly", "yearly"] as const;
export type BillingCycle = (typeof billingCycles)[number];

export const subscriptionStatuses = ["active", "paused", "cancelled"] as const;
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];

/** What a parser rule does with a matching SMS: make a transaction (out, in, transfer) or drop it unstored (ignore). */
export const parserRuleActions = ["out", "in", "transfer", "withdrawal", "ignore"] as const;
export type ParserRuleAction = (typeof parserRuleActions)[number];

/** parsed = a rule read it and made a transaction; needs_review = no rule could read it */
export const smsStatuses = ["parsed", "needs_review", "confirmed", "ignored", "duplicate"] as const;
export type SmsStatus = (typeof smsStatuses)[number];

export const messageStatuses = ["new", "read", "replied", "spam", "archived"] as const;
export type MessageStatus = (typeof messageStatuses)[number];

export const projectAreas = ["work", "freelance", "personal", "learning"] as const;
export type ProjectArea = (typeof projectAreas)[number];

export const projectStatuses = ["active", "on_hold", "done", "archived"] as const;
export type ProjectStatus = (typeof projectStatuses)[number];

export const taskStatuses = ["todo", "doing", "done"] as const;
export type TaskStatus = (typeof taskStatuses)[number];

export const taskPriorities = ["low", "normal", "high"] as const;
export type TaskPriority = (typeof taskPriorities)[number];

export const courseStatuses = ["not_started", "in_progress", "done"] as const;
export type CourseStatus = (typeof courseStatuses)[number];

export const workDayStatuses = ["worked", "off", "leave", "holiday"] as const;
export type WorkDayStatus = (typeof workDayStatuses)[number];

export const jobKinds = ["employment", "freelance"] as const;
export type JobKind = (typeof jobKinds)[number];

export const reminderRepeats = ["none", "daily", "weekly", "monthly", "yearly"] as const;
export type ReminderRepeat = (typeof reminderRepeats)[number];

export const pushPlatforms = ["ios", "android", "web"] as const;
export type PushPlatform = (typeof pushPlatforms)[number];

/** Scopes an API key (used by Apple Shortcuts) can hold. */
export const apiKeyScopes = ["ingest:sms", "transactions:write", "tasks:write", "projects:write", "read"] as const;
export type ApiKeyScope = (typeof apiKeyScopes)[number];

/** Modules that can send notifications; used for per-module notification settings. */
export const notificationModules = [
  "money",
  "subscriptions",
  "review",
  "messages",
  "tasks",
  "learning",
  "work",
  "reminders",
] as const;
export type NotificationModule = (typeof notificationModules)[number];
