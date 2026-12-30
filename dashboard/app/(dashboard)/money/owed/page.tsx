import { Suspense } from "react";
import { io } from "next/cache";
import { Button, PageHeader } from "@/components/ui";
import { accountOptions, getOwed, listOwed, listSettleableExpenses, moneyContext } from "@/lib/money";
import { OwedList } from "./owed-list";

export const metadata = { title: "Owed to me" };

export default function OwedPage({ searchParams }: PageProps<"/money/owed">) {
  return (
    <>
      <PageHeader kicker="Money" title="Owed to me" actions={<Button href="/money">Back to Money</Button>} />
      <Suspense fallback={<div className="panel" aria-busy="true" style={{ minHeight: 160 }} />}>
        <Owed searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Owed({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await io();
  const [overview, expenses, accounts, ctx] = await Promise.all([listOwed(), listSettleableExpenses(), accountOptions(), moneyContext()]);
  // ?expense=<id>: opened from an expense ("Someone owes me for this")
  const expenseId = typeof sp.expense === "string" ? sp.expense : undefined;
  const focus = expenseId ? await getOwed(expenseId).catch(() => null) : null;
  // &split=1: opened from "Split this bill"
  return <OwedList overview={overview} expenses={expenses} accounts={accounts.filter((a) => !a.archived)} timezone={ctx.timezone} focus={focus} splitFirst={sp.split === "1"} />;
}
