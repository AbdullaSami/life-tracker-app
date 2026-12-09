import { Suspense } from "react";
import { io } from "next/cache";
import { headers } from "next/headers";
import { count } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PageHeader } from "@/components/ui";
import { listApiKeys } from "@/lib/api-keys";
import { listContactSites } from "@/lib/messages";
import { listRates } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { ContactSites } from "./contact-sites";
import { ApiKeys, ExportData, MoneySettings, Notifications, StudyGoal } from "./settings-client";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <Suspense fallback={<div className="panel" aria-busy="true" style={{ minHeight: 320 }} />}>
        <SettingsSections />
      </Suspense>
    </>
  );
}

async function SettingsSections() {
  await io();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "your-dashboard";
  const proto = h.get("x-forwarded-proto") ?? "https";
  const db = await getDb();
  const [settings, keys, sites, rates, [devices]] = await Promise.all([
    getSettings(),
    listApiKeys(),
    listContactSites(),
    listRates(),
    db.select({ n: count() }).from(schema.pushTokens),
  ]);
  return (
    <>
      <ApiKeys keys={keys} tz={settings.timezone} />
      <ContactSites sites={sites} endpoint={`${proto}://${host}/api/v1/public/contact`} />
      <Notifications notifications={settings.notifications} devices={devices?.n ?? 0} />
      <MoneySettings baseCurrency={settings.baseCurrency} rates={rates} />
      <StudyGoal minutes={settings.studyGoalMinutesPerWeek} />
      <ExportData />
    </>
  );
}
