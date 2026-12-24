import { RefreshControl, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { formatMoney, type Account } from '@life/domain';
import { Button, Empty, Panel, Screen, Section, StatTile, Stats, Text } from '@/components/ui';
import { AccountRow, totalsByCurrency } from '@/components/money/account-row';
import { BalanceToggle } from '@/components/money/balance-toggle';
import { useHideBalances } from '@/lib/preferences';
import { QueryState } from '@/components/shell/query-state';
import { useAccounts, useBanks } from '@/lib/money';

/** Every account and its balance, grouped by bank, with totals per currency. */
export default function AccountsScreen() {
  const accounts = useAccounts();
  const banks = useBanks();
  const [hideBalances] = useHideBalances();
  const active = (accounts.data ?? []).filter((a) => !a.archived);

  if (!accounts.data) {
    return (
      <Screen>
        <QueryState error={accounts.error} onRetry={() => accounts.refetch()} />
      </Screen>
    );
  }

  const groups: { title: string; accounts: Account[] }[] = [
    ...(banks.data ?? []).map((b) => ({ title: b.name, accounts: active.filter((a) => a.bankId === b.id) })),
    { title: 'Cash and wallets', accounts: active.filter((a) => !a.bankId) },
  ].filter((g) => g.accounts.length > 0);
  const totals = totalsByCurrency(active);
  // Deposit and withdraw move money to and from the cash account
  const hasCash = active.some((a) => a.kind === 'cash');

  return (
    <Screen refreshControl={<RefreshControl refreshing={accounts.isRefetching} onRefresh={() => void Promise.all([accounts.refetch(), banks.refetch()])} />}>
      <Stack.Screen options={{ headerRight: () => <BalanceToggle /> }} />
      {active.length === 0 ? (
        <Panel>
          <Empty>No accounts yet. Add them on the dashboard under Banks and accounts.</Empty>
        </Panel>
      ) : (
        <>
          <Stats>
            {totals.slice(0, 3).map((t) => (
              <StatTile key={t.currency} label={totals.length > 1 ? `Total in ${t.currency}` : 'Total'} value={hideBalances ? '•••••' : formatMoney(t.totalMinor, t.currency, { currency: false })} unit={t.currency} />
            ))}
          </Stats>
          <Button icon="download" onPress={() => router.push('/statement')}>
            Account statement (PDF or Excel)
          </Button>
          {groups.map((g) => (
            <Section key={g.title} title={g.title}>
              <Panel list>
                {g.accounts.map((a) => (
                  <View key={a.id}>
                    <AccountRow account={a} banks={banks.data} hidden={hideBalances} />
                    <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 10 }}>
                      {a.kind !== 'cash' && hasCash ? (
                        <>
                          <Button size="sm" onPress={() => router.push({ pathname: '/transaction/new', params: { move: 'deposit', bankId: a.id } })}>
                            Deposit
                          </Button>
                          <Button size="sm" onPress={() => router.push({ pathname: '/transaction/new', params: { move: 'withdraw', bankId: a.id } })}>
                            Withdraw
                          </Button>
                        </>
                      ) : null}
                      {a.kind === 'cash' ? (
                        <Button size="sm" accessibilityLabel={`Cash check for ${a.name}`} onPress={() => router.push({ pathname: '/cash-check', params: { accountId: a.id } })}>
                          Cash check
                        </Button>
                      ) : null}
                      <Button size="sm" accessibilityLabel={`Statement for ${a.name}`} onPress={() => router.push({ pathname: '/statement', params: { accountId: a.id } })}>
                        Statement
                      </Button>
                    </View>
                  </View>
                ))}
              </Panel>
            </Section>
          ))}
          <Text variant="label" tone="muted">
            Balances are the opening balance plus every transaction recorded here. Tap an account to see its transactions.
          </Text>
        </>
      )}
    </Screen>
  );
}
