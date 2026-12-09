import "server-only";
import { getDb, schema } from "@/db";
import { getSettings } from "@/lib/settings";

/**
 * Everything in the database as one JSON document (Settings > Export all data).
 * Left out on purpose: API key hashes, push tokens, rate-limit counters and sender IP hashes.
 * Account numbers stay encrypted at rest, so only their last 4 digits are exported.
 */
export async function exportAll() {
  const db = await getDb();
  const [
    settings,
    banks,
    accounts,
    categories,
    transactions,
    budgets,
    savingsGoals,
    exchangeRates,
    subscriptions,
    subscriptionPayments,
    parserRules,
    smsMessages,
    contactSites,
    contactMessages,
    projects,
    tasks,
    courses,
    studySessions,
    jobs,
    workDays,
    reminders,
    apiKeys,
  ] = await Promise.all([
    getSettings(),
    db.select().from(schema.banks),
    db.select().from(schema.accounts),
    db.select().from(schema.categories),
    db.select().from(schema.transactions),
    db.select().from(schema.budgets),
    db.select().from(schema.savingsGoals),
    db.select().from(schema.exchangeRates),
    db.select().from(schema.subscriptions),
    db.select().from(schema.subscriptionPayments),
    db.select().from(schema.parserRules),
    db.select().from(schema.smsMessages),
    db.select().from(schema.contactSites),
    db.select().from(schema.contactMessages),
    db.select().from(schema.projects),
    db.select().from(schema.tasks),
    db.select().from(schema.courses),
    db.select().from(schema.studySessions),
    db.select().from(schema.jobs),
    db.select().from(schema.workDays),
    db.select().from(schema.reminders),
    db.select().from(schema.apiKeys),
  ]);
  return {
    app: "life-tracker",
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    banks,
    accounts: accounts.map((a) => omit(a, "numberEncrypted")),
    categories,
    transactions,
    budgets,
    savingsGoals,
    exchangeRates,
    subscriptions,
    subscriptionPayments,
    parserRules,
    smsMessages,
    contactSites,
    contactMessages: contactMessages.map((m) => omit(m, "ipHash")),
    projects,
    tasks,
    courses,
    studySessions,
    jobs,
    workDays,
    reminders,
    apiKeys: apiKeys.map((k) => omit(k, "hash")),
  };
}

/** A copy of the row without one secret column. */
function omit<T extends object, K extends keyof T>(row: T, key: K): Omit<T, K> {
  const copy = { ...row };
  delete copy[key];
  return copy;
}
