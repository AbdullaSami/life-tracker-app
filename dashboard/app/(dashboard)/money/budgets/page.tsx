import { Suspense } from "react";
import { io } from "next/cache";
import { formatMonth } from "@life/domain";
import { Button, PageHeader } from "@/components/ui";
import { budgetsForMonth, listCategories, moneySummary, spendingPlan } from "@/lib/money";
import { BudgetsEditor } from "./budgets-editor";

export const metadata = { title: "Categories and budgets" };

export default function BudgetsPage() {
  return (
    <>
      <PageHeader kicker="Money" title="Categories and budgets" actions={<Button href="/money">Back to Money</Button>} />
      <Suspense fallback={<div className="panel" aria-busy="true" style={{ minHeight: 240 }} />}>
        <Budgets />
      </Suspense>
    </>
  );
}

async function Budgets() {
  await io();
  const plan = await spendingPlan();
  const [categories, budgets, summary] = await Promise.all([listCategories({ includeArchived: true }), budgetsForMonth(plan.month), moneySummary(plan.month)]);
  const spent = Object.fromEntries(summary.byCategory.map((c) => [c.categoryId ?? "", c.spentMinor]));
  return (
    <BudgetsEditor
      monthLabel={formatMonth(plan.month)}
      month={plan.month}
      plan={plan}
      categories={categories}
      budgets={Object.fromEntries(budgets.map((b) => [b.categoryId ?? "", b.amountMinor]))}
      spent={spent}
    />
  );
}
