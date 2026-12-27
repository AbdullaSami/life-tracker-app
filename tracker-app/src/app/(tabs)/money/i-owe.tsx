import { Pressable, RefreshControl } from 'react-native';
import { router } from 'expo-router';
import { debtStatusLabel, debtText, formatDayMonth, formatMoney, todayIn, type Debt } from '@life/domain';
import { Badge, Button, Empty, Panel, ProgressBar, Row, Screen, Section, StatTile, Stats, Text, type Tone } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useDebts } from '@/lib/money';

const day = (iso: string) => formatDayMonth(todayIn(undefined, new Date(iso)));
const statusTone: Record<Debt['status'], Tone> = { open: 'coral', repaid: 'nile', settled: 'nile', forgiven: 'neutral' };

/** I owe: money you borrowed and what is still to pay back. */
export default function IOweScreen() {
  const debts = useDebts();
  const data = debts.data;
  const open = (d: Debt) => router.push(`/debt/${d.id}`);
  if (!data)
    return (
      <Screen>
        <QueryState error={debts.error} onRetry={() => debts.refetch()} />
      </Screen>
    );
  return (
    <Screen refreshControl={<RefreshControl refreshing={debts.isRefetching} onRefresh={() => void debts.refetch()} />}>
      <Stats>
        <StatTile label="You still owe" value={formatMoney(data.totalRemainingMinor, data.currency, { currency: false })} unit={data.currency} />
        <StatTile label="People" value={String(data.people.length)} unit={data.people.length ? data.people.slice(0, 2).map((p) => p.lender).join(', ') + (data.people.length > 2 ? '…' : '') : 'nobody'} />
      </Stats>
      <Button variant="primary" icon="plus" block onPress={() => router.push('/debt/new')}>
        I borrowed money
      </Button>
      <Text variant="label" tone="muted">
        Money you borrow raises the account it goes into, and paying it back takes it out. Neither counts as income, spending or saved.
      </Text>

      {data.people.length > 1 ? (
        <Section title="By person">
          <Panel list>
            {data.people.map((p) => (
              <Row key={p.lender} between style={{ paddingVertical: 10 }}>
                <Text style={{ flex: 1 }}>
                  {p.lender}
                  {p.count > 1 ? ` · ${p.count} loans` : ''}
                </Text>
                <Text variant="figure" tone="coral">
                  {formatMoney(p.remainingBaseMinor, data.currency)}
                </Text>
              </Row>
            ))}
          </Panel>
        </Section>
      ) : null}

      <Section title="Still to pay back">
        {data.open.length === 0 ? (
          <Panel>
            <Empty>You owe nobody right now.</Empty>
          </Panel>
        ) : (
          <Panel list>
            {data.open.map((d) => (
              <Pressable key={d.id} onPress={() => open(d)} accessibilityRole="button" accessibilityLabel={`You owe ${d.lender} ${formatMoney(d.remainingMinor, d.currency)}`} style={({ pressed }) => [{ gap: 6, paddingVertical: 12 }, pressed && { opacity: 0.6 }]}>
                <Row between>
                  <Text variant="bodyMedium" style={{ flex: 1 }}>
                    {d.lender}
                  </Text>
                  <Text variant="figure" tone="coral">
                    {formatMoney(d.remainingMinor, d.currency)}
                  </Text>
                </Row>
                <Text variant="label" tone="muted">
                  Borrowed {formatMoney(d.borrowedMinor, d.currency)}
                  {d.borrows[0] ? ` · ${day(d.borrows[0].occurredAt)}` : ''}
                  {d.note ? ` · ${d.note}` : ''}
                </Text>
                <ProgressBar share={d.borrowedMinor ? (Math.min(d.repaidMinor, d.borrowedMinor) / d.borrowedMinor) * 100 : 0} tone="nile" label={`Paid back of what you borrowed from ${d.lender}`} />
                <Text variant="label" tone="muted">
                  {debtText(d)}
                </Text>
              </Pressable>
            ))}
          </Panel>
        )}
      </Section>

      {data.closed.length > 0 ? (
        <Section title="Paid back, settled or forgiven">
          <Panel list>
            {data.closed.map((d) => (
              <Pressable key={d.id} onPress={() => open(d)} accessibilityRole="button" accessibilityLabel={`Open the loan from ${d.lender}`} style={({ pressed }) => [{ gap: 4, paddingVertical: 12 }, pressed && { opacity: 0.6 }]}>
                <Row between>
                  <Text style={{ flex: 1 }}>{d.lender}</Text>
                  <Badge tone={statusTone[d.status]}>{debtStatusLabel[d.status]}</Badge>
                </Row>
                <Text variant="label" tone="muted">
                  {d.borrows[0] ? day(d.borrows[0].occurredAt) : day(d.createdAt)} · {debtText(d)}
                </Text>
              </Pressable>
            ))}
          </Panel>
        </Section>
      ) : null}
    </Screen>
  );
}
