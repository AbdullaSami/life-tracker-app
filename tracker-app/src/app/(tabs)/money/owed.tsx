import { Pressable, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { formatDayMonth, formatMoney, owedStatusLabel, owedText, todayIn, type OwedItem } from '@life/domain';
import { Badge, Button, Empty, Panel, ProgressBar, Row, Screen, Section, StatTile, Stats, Text, type Tone } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useOwed } from '@/lib/money';

const title = (i: OwedItem) => i.expense.merchant || i.expense.note || 'Expense';
const day = (iso: string) => formatDayMonth(todayIn(undefined, new Date(iso)));
const statusTone: Record<NonNullable<OwedItem['status']>, Tone> = { open: 'coral', paid: 'nile', settled: 'nile', forgiven: 'neutral' };

/** Owed to me: expenses you paid for someone else and what is still owed. */
export default function OwedScreen() {
  const owed = useOwed();
  const data = owed.data;
  const open = (i: OwedItem) => router.push(`/owed/${i.expense.id}`);
  if (!data)
    return (
      <Screen>
        <QueryState error={owed.error} onRetry={() => owed.refetch()} />
      </Screen>
    );
  return (
    <Screen refreshControl={<RefreshControl refreshing={owed.isRefetching} onRefresh={() => void owed.refetch()} />}>
      <Stats>
        <StatTile label="Still owed to you" value={formatMoney(data.totalRemainingMinor, data.currency, { currency: false })} unit={data.currency} />
        <StatTile label="Expenses" value={String(data.open.length)} unit="not paid back" />
      </Stats>
      <Button variant="primary" icon="plus" block onPress={() => router.push('/owed/new')}>
        Someone owes me
      </Button>

      <Section title="Still owed">
        {data.open.length === 0 ? (
          <Panel>
            <Empty>Nobody owes you anything right now.</Empty>
          </Panel>
        ) : (
          <Panel list>
            {data.open.map((i) => (
              <Pressable key={i.expense.id} onPress={() => open(i)} accessibilityRole="button" accessibilityLabel={`${i.owedBy} owes ${formatMoney(i.remainingMinor, i.expense.currency)} for ${title(i)}`} style={({ pressed }) => [{ gap: 6, paddingVertical: 12 }, pressed && { opacity: 0.6 }]}>
                <Row between>
                  <Text variant="bodyMedium" style={{ flex: 1 }}>
                    {i.owedBy}
                  </Text>
                  <Text variant="figure" tone="coral">
                    {formatMoney(i.remainingMinor, i.expense.currency)}
                  </Text>
                </Row>
                <Text variant="label" tone="muted">
                  {title(i)} · {formatMoney(i.expense.amountMinor, i.expense.currency)} · {day(i.expense.occurredAt)}
                </Text>
                <ProgressBar share={i.owedMinor ? (Math.min(i.paidBackMinor, i.owedMinor) / i.owedMinor) * 100 : 0} tone="nile" label={`Paid back of what ${i.owedBy} owes`} />
                <Text variant="label" tone="muted">
                  {owedText({ ...i, currency: i.expense.currency })}
                </Text>
                {i.shares?.length ? (
                  <Text variant="label" tone="muted">
                    {i.shares.map((x) => `${x.name} ${x.status === 'paid' ? 'paid' : formatMoney(x.remainingMinor, i.expense.currency, { currency: false })}`).join(' · ')}
                    {i.myShareMinor != null ? ` · your share ${formatMoney(i.myShareMinor, i.expense.currency, { currency: false })}` : ''}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </Panel>
        )}
      </Section>

      {data.unmarked.length > 0 ? (
        <Section title="Money came back, amount owed not set">
          <Panel list>
            {data.unmarked.map((i) => (
              <Pressable key={i.expense.id} onPress={() => open(i)} accessibilityRole="button" accessibilityLabel={`Set what is owed for ${title(i)}`} style={({ pressed }) => [{ gap: 4, paddingVertical: 12 }, pressed && { opacity: 0.6 }]}>
                <Row between>
                  <Text style={{ flex: 1 }}>{title(i)}</Text>
                  <Text variant="label" tone="nile">
                    Set what is owed
                  </Text>
                </Row>
                <Text variant="label" tone="muted">
                  {formatMoney(i.expense.amountMinor, i.expense.currency)} · {day(i.expense.occurredAt)} · {owedText({ ...i, currency: i.expense.currency })}
                </Text>
              </Pressable>
            ))}
          </Panel>
        </Section>
      ) : null}

      {data.closed.length > 0 ? (
        <Section title="Paid back, settled or forgiven">
          <Panel list>
            {data.closed.map((i) => (
              <Pressable key={i.expense.id} onPress={() => open(i)} accessibilityRole="button" accessibilityLabel={`Open ${title(i)}`} style={({ pressed }) => [{ gap: 4, paddingVertical: 12 }, pressed && { opacity: 0.6 }]}>
                <Row between>
                  <Text style={{ flex: 1 }}>
                    {title(i)} · {i.owedBy}
                  </Text>
                  {i.status ? <Badge tone={statusTone[i.status]}>{owedStatusLabel[i.status]}</Badge> : null}
                </Row>
                <View>
                  <Text variant="label" tone="muted">
                    {day(i.expense.occurredAt)} · {owedText({ ...i, currency: i.expense.currency })}
                  </Text>
                </View>
              </Pressable>
            ))}
          </Panel>
        </Section>
      ) : null}
    </Screen>
  );
}
