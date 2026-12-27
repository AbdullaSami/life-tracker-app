import { useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { ActionSheetIOS } from '@/lib/dialogs';
import { addMonths, formatMoney, formatMonth, percent } from '@life/domain';
import { Banner, Button, CategoryRow, Empty, ListRow, Panel, Screen, ScreenHeader, Section, StatTile, Stats, Text } from '@/components/ui';
import { AccountRow, sortAccounts, totalsByCurrency } from '@/components/money/account-row';
import { BalanceToggle, maskedMoney } from '@/components/money/balance-toggle';
import { GoalRow } from '@/components/money/goal-row';
import { PossibleDuplicates, RecentlyDeleted } from '@/components/money/money-checks';
import { TransactionItem } from '@/components/money/transaction-item';
import { QueryState } from '@/components/shell/query-state';
import { moneyKeys, useAccounts, useBanks, useCategories, useDebts, useMoneySummary, useOwed, useSavingsGoals, useTransactions } from '@/lib/money';
import { useQueryClient } from '@tanstack/react-query';
import { useHideBalances } from '@/lib/preferences';
import { makeStyles } from '@/theme';

export default function MoneyScreen() {
  const [showAll, setShowAll] = useState(false);
  const [month, setMonth] = useState<string | undefined>(undefined); // "2026-12"; undefined = this month
  const summary = useMoneySummary(month);
  const recent = useTransactions({ limit: 4, month });
  const goals = useSavingsGoals();
  const accounts = useAccounts();
  const banks = useBanks();
  const [hideBalances] = useHideBalances();
  const activeAccounts = sortAccounts((accounts.data ?? []).filter((a) => !a.archived));
  const totals = totalsByCurrency(activeAccounts);
  const categories = useCategories();
  const owed = useOwed();
  const debts = useDebts();
  const s = useStyles();

  const data = summary.data;
  const currentMonth = data?.month ?? `${new Date().toISOString().slice(0, 7)}-01`;

  function pickMonth() {
    const thisMonth = new Date().toISOString().slice(0, 7);
    const options = Array.from({ length: 6 }, (_, i) => addMonths(`${thisMonth}-01`, -i));
    ActionSheetIOS.showActionSheetWithOptions({ title: "Month", options: [...options.map((o) => formatMonth(o)), "Cancel"], cancelButtonIndex: options.length }, (i) => {
      const picked = options[i];
      if (picked) setMonth(picked.slice(0, 7) === thisMonth ? undefined : picked.slice(0, 7));
    });
  }

  const refreshing = summary.isRefetching || recent.isRefetching;
  const qc = useQueryClient();
  const refresh = () => {
    void Promise.all([
      summary.refetch(),
      recent.refetch(),
      goals.refetch(),
      accounts.refetch(),
      qc.invalidateQueries({ queryKey: moneyKeys.duplicates }),
      qc.invalidateQueries({ queryKey: moneyKeys.deleted }),
      owed.refetch(),
      debts.refetch(),
    ]);
  };
  const m = (minor: number) => formatMoney(minor, data?.currency ?? 'EGP', { currency: false });
  const alert = data?.budgetAlerts[0];
  const spent = data?.byCategory ?? [];
  const shownSpent = showAll ? spent : spent.slice(0, 5);
  const items = recent.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <ScreenHeader
        title="Money"
        right={
          <Pressable onPress={pickMonth} accessibilityRole="button" accessibilityLabel={`Month: ${formatMonth(currentMonth)}. Change month`} style={({ pressed }) => [s.pill, pressed && { opacity: 0.6 }]}>
            <Text variant="figure">{formatMonth(currentMonth)}</Text>
          </Pressable>
        }
      />

      {!data ? (
        <QueryState error={summary.error} onRetry={() => summary.refetch()} />
      ) : (
        <>
          <Stats>
            <StatTile label="Income" value={m(data.incomeMinor)} unit={data.currency} />
            <StatTile label="Spent" value={m(data.spentMinor)} unit={data.currency} />
            <StatTile label="Saved" value={m(data.savedMinor)} unit={data.currency} />
          </Stats>

          {alert && alert.budgetMinor ? (
            <Banner
              tone="coral"
              title={`${alert.name} is at ${alert.budgetPercent}% of its ${formatMoney(alert.budgetMinor, data.currency)} budget`}
              sub={
                alert.averageMinor > 0 && alert.spentMinor > alert.averageMinor
                  ? `It is ${percent(alert.spentMinor - alert.averageMinor, alert.averageMinor)}% higher than your 3-month average.`
                  : data.budgetAlerts.length > 1
                    ? `${data.budgetAlerts.length - 1} more ${data.budgetAlerts.length === 2 ? 'category is' : 'categories are'} near the limit.`
                    : undefined
              }
              href="/money/budgets"
            />
          ) : null}

          {activeAccounts.length > 0 ? (
            <Section title="Accounts" right={<BalanceToggle />} action={{ label: activeAccounts.length > 4 ? `All ${activeAccounts.length}` : 'All', href: '/money/accounts' }}>
              <Panel list>
                {activeAccounts.slice(0, 4).map((a) => (
                  <AccountRow key={a.id} account={a} banks={banks.data} hidden={hideBalances} />
                ))}
              </Panel>
              <Text variant="label" tone="muted">
                {totals.map((t) => maskedMoney(formatMoney(t.totalMinor, t.currency), t.currency, hideBalances)).join(" · ")} in total
              </Text>
              {activeAccounts.some((a) => a.kind === 'cash') ? (
                <View style={{ alignItems: 'flex-start' }}>
                  <Button size="sm" icon="wallet" onPress={() => router.push('/cash-check')}>
                    Cash check
                  </Button>
                </View>
              ) : null}
            </Section>
          ) : null}

          <Section title="Where it went" action={{ label: 'Budgets', href: '/money/budgets' }}>
            <Panel>
              {spent.length === 0 ? (
                <Empty>Nothing spent yet this month.</Empty>
              ) : (
                <>
                  {shownSpent.map((c) => (
                    <CategoryRow
                      key={c.categoryId ?? 'none'}
                      name={c.name}
                      amount={c.budgetMinor ? `${formatMoney(c.spentMinor, data.currency)} of ${formatMoney(c.budgetMinor, data.currency)}` : `${formatMoney(c.spentMinor, data.currency)} · ${c.sharePercent}%`}
                      share={c.budgetMinor ? (c.budgetPercent ?? 0) : c.sharePercent}
                      budget={!!c.budgetMinor}
                    />
                  ))}
                  {spent.length > 5 ? (
                    <Button size="sm" variant="ghost" onPress={() => setShowAll((v) => !v)} accessibilityLabel={showAll ? 'Show fewer categories' : 'Show all categories'}>
                      {showAll ? 'Show less' : `Show ${spent.length - 5} more`}
                    </Button>
                  ) : null}
                </>
              )}
            </Panel>
          </Section>
        </>
      )}


      {goals.data && goals.data.length > 0 ? (
        <Section title="Savings goals">
          <Panel>
            {goals.data.map((g) => (
              <GoalRow key={g.id} goal={g} />
            ))}
          </Panel>
        </Section>
      ) : null}

      <Section title="Owed to me">
        <Panel list>
          <ListRow
            icon="wallet"
            label={
              owed.data?.open.length
                ? `${owed.data.open.length} ${owed.data.open.length === 1 ? 'expense' : 'expenses'} not paid back yet`
                : owed.data?.unmarked.length
                  ? `Money came back for ${owed.data.unmarked.length}: set what's owed`
                  : 'Expenses you paid for someone else'
            }
            value={owed.data?.totalRemainingMinor ? formatMoney(owed.data.totalRemainingMinor, owed.data.currency) : undefined}
            href="/money/owed"
          />
        </Panel>
      </Section>

      <Section title="I owe">
        <Panel list>
          <ListRow
            icon="wallet"
            label={debts.data?.open.length ? `${debts.data.open.length} ${debts.data.open.length === 1 ? 'loan' : 'loans'} to pay back` : 'Money you borrowed from someone'}
            value={debts.data?.totalRemainingMinor ? formatMoney(debts.data.totalRemainingMinor, debts.data.currency) : undefined}
            href="/money/i-owe"
          />
        </Panel>
      </Section>

      <PossibleDuplicates accounts={accounts.data} categories={categories.data} />

      <Section title="Recent" action={{ label: 'All', href: '/money/transactions' }}>
        {items.length === 0 ? (
          <Panel>
            <Empty>{recent.isPending ? 'Loading…' : 'No transactions yet. Tap + to add one.'}</Empty>
          </Panel>
        ) : (
          <Panel list>
            {items.map((tx) => (
              <TransactionItem key={tx.id} tx={tx} accounts={accounts.data} categories={categories.data} />
            ))}
          </Panel>
        )}
      </Section>

      <RecentlyDeleted accounts={accounts.data} categories={categories.data} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  pill: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line },
}));
