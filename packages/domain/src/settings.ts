import type { ApiKeyScope, NotificationModule } from "./enums";

/** What each API key scope allows, as Settings words it. */
export const apiKeyScopeLabel: Record<ApiKeyScope, string> = {
  "ingest:sms": "can only send bank messages",
  "transactions:write": "can only add transactions",
  "tasks:write": "can only add and read tasks and projects",
  "projects:write": "can create projects, milestones and payments",
  read: "can read your data",
};

/** Short names for the Shortcuts each scope is for. */
export const apiKeyScopeUse: Record<ApiKeyScope, string> = {
  "ingest:sms": "Bank SMS",
  "transactions:write": "Log cash expense",
  "tasks:write": "Agent tasks",
  "projects:write": "Agent projects",
  read: "Read-only",
};

/** Notification switches, in the order Settings lists them. Modules that never send are left out. */
export const notificationSettings: { module: NotificationModule; label: string; detail: string }[] = [
  { module: "review", label: "Bank messages to review", detail: "When a bank SMS could not be read on its own" },
  { module: "money", label: "Budget alerts", detail: "At 80% and 100% of a budget" },
  { module: "subscriptions", label: "Bills and subscriptions", detail: "3 days before due, trials, price changes" },
  { module: "messages", label: "Portfolio messages", detail: "Each new contact-form message" },
  { module: "reminders", label: "Reminders", detail: "At the time you set" },
  { module: "learning", label: "Daily learning nudge", detail: "Mornings, while the week is under your goal" },
];

/** "••3f9a": the last 4 characters of a key prefix, as the design shows keys. */
export const keyHint = (prefix: string): string => `••${prefix.slice(-4)}`;

/** The budget threshold just crossed (80 or 100), or null. Amounts in the same unit. */
export function crossedBudget(before: number, after: number, budget: number): 80 | 100 | null {
  if (budget <= 0 || after <= before) return null;
  for (const t of [100, 80] as const) if (before * 100 < t * budget && after * 100 >= t * budget) return t;
  return null;
}
