import { Suspense } from "react";
import { io } from "next/cache";
import { PageHeader } from "@/components/ui";
import { listBanks } from "@/lib/banks";
import { listAccounts } from "@/lib/money";
import { BanksEditor } from "./banks-editor";

export const metadata = { title: "Banks and accounts" };

export default function BanksPage() {
  return (
    <Suspense fallback={<PageHeader kicker="Used to match bank SMS to the right account" title="Banks and accounts" />}>
      <Banks />
    </Suspense>
  );
}

async function Banks() {
  await io();
  const [banks, accounts] = await Promise.all([listBanks(), listAccounts({ includeArchived: true })]);
  return <BanksEditor banks={banks} accounts={accounts} />;
}
