import { Suspense } from "react";
import { io } from "next/cache";
import { headers } from "next/headers";
import { Empty, PageHeader, Panel } from "@/components/ui";
import { listContactSites } from "@/lib/messages";
import { ContactSites } from "./contact-sites";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <Suspense fallback={<div className="panel" aria-busy="true" style={{ minHeight: 160 }} />}>
        <Sites />
      </Suspense>
      <Panel>
        <Empty>API keys, notifications, currency and exchange rates, and export come in phase 8.</Empty>
      </Panel>
    </>
  );
}

async function Sites() {
  await io();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "your-dashboard";
  const proto = h.get("x-forwarded-proto") ?? "https";
  return <ContactSites sites={await listContactSites()} endpoint={`${proto}://${host}/api/v1/public/contact`} />;
}
