import "server-only";
import { eq } from "drizzle-orm";
import { notificationModules, type Settings, type SettingsPatch } from "@life/domain";
import { getDb, schema } from "@/db";

const defaultNotifications = Object.fromEntries(notificationModules.map((m) => [m, true])) as Settings["notifications"];

function toApi(row: typeof schema.settings.$inferSelect): Settings {
  return {
    baseCurrency: row.baseCurrency as Settings["baseCurrency"],
    timezone: row.timezone,
    expectedMonthlyIncomeMinor: row.expectedMonthlyIncomeMinor,
    notifications: { ...defaultNotifications, ...row.notifications },
    studyGoalMinutesPerWeek: row.studyGoalMinutesPerWeek,
    invoiceName: row.invoiceName,
    invoiceDetails: row.invoiceDetails,
    invoicePaymentLink: row.invoicePaymentLink,
  };
}

/** The single settings row, created with defaults on first read. */
export async function getSettings(): Promise<Settings> {
  const db = await getDb();
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  if (row) return toApi(row);
  const [created] = await db.insert(schema.settings).values({ id: 1 }).onConflictDoNothing().returning();
  return created ? toApi(created) : getSettings();
}

export async function updateSettings(patch: SettingsPatch): Promise<Settings> {
  const current = await getSettings();
  const db = await getDb();
  const [row] = await db
    .update(schema.settings)
    .set({
      ...patch,
      notifications: patch.notifications ? { ...current.notifications, ...patch.notifications } : undefined,
    })
    .where(eq(schema.settings.id, 1))
    .returning();
  return toApi(row!);
}
