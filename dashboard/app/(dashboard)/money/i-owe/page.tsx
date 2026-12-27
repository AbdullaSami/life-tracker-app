import { Suspense } from "react";
import { io } from "next/cache";
import { Button, PageHeader } from "@/components/ui";
import { accountOptions, getDebt, listDebts, moneyContext } from "@/lib/money";
import { DebtList } from "./debt-list";

export const metadata = { title: "I owe" };

export default function IOwePage({ searchParams }: PageProps<"/money/i-owe">) {
  return (
    <>
      <PageHeader kicker="Money" title="I owe" actions={<Button href="/money">Back to Money</Button>} />
      <Suspense fallback={<div className="panel" aria-busy="true" style={{ minHeight: 160 }} />}>
        <Debts searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Debts({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await io();
  const [overview, accounts, ctx] = await Promise.all([listDebts(), accountOptions(), moneyContext()]);
  // ?debt=<id>: opened from a transaction that borrowed or paid back
  const debtId = typeof sp.debt === "string" ? sp.debt : undefined;
  const focus = debtId ? await getDebt(debtId).catch(() => null) : null;
  return <DebtList overview={overview} accounts={accounts.filter((a) => !a.archived)} timezone={ctx.timezone} focus={focus} />;
}
