import { formatMoney } from '@life/domain';
import { CategoryRow, Empty, Panel, Screen, Section, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useMoneySummary } from '@/lib/money';

/** Budgets this month (edited on the dashboard: Money > Edit budgets). */
export default function BudgetsScreen() {
  const summary = useMoneySummary();
  const data = summary.data;
  if (!data) return <Screen><QueryState error={summary.error} onRetry={() => summary.refetch()} /></Screen>;
  const budgeted = data.byCategory.filter((c) => c.budgetMinor);
  const fmt = (m: number) => formatMoney(m, data.currency, { currency: false });
  return (
    <Screen>
      <Section title="This month">
        <Panel>
          <CategoryRow
            name="All spending"
            amount={`${fmt(data.spentMinor)} of ${fmt(data.spendableMinor)}`}
            share={data.spendableMinor ? (data.spentMinor / data.spendableMinor) * 100 : 0}
            budget
          />
          {budgeted.length === 0 ? (
            <Empty>No category budgets yet. Set them on the dashboard under Money, Edit budgets.</Empty>
          ) : (
            budgeted.map((c) => <CategoryRow key={c.categoryId ?? 'none'} name={c.name} amount={`${fmt(c.spentMinor)} of ${fmt(c.budgetMinor!)}`} share={c.budgetPercent ?? 0} budget />)
          )}
        </Panel>
      </Section>
      <Text variant="label" tone="muted">
        A bar turns coral at 80% of its budget.
      </Text>
    </Screen>
  );
}
