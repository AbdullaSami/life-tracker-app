import { Suspense } from "react";
import { io } from "next/cache";
import { Button, PageHeader } from "@/components/ui";
import { listSavingsGoals } from "@/lib/money";
import { SavingsGoals } from "./savings-goals";

export const metadata = { title: "Savings goals" };

export default function SavingsPage() {
  return (
    <>
      <PageHeader kicker="Money" title="Savings goals" actions={<Button href="/money">Back to Money</Button>} />
      <Suspense fallback={<div className="panel" aria-busy="true" style={{ minHeight: 160 }} />}>
        <Goals />
      </Suspense>
    </>
  );
}

async function Goals() {
  await io();
  return <SavingsGoals goals={await listSavingsGoals({ includeArchived: true })} />;
}
