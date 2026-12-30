import { View } from 'react-native';
import { equalRows, formatMoney, parseAmountToMinor, type SplitRow } from '@life/domain';
import { Button, Field, Input, Panel, Row, Text } from '@/components/ui';
import { PeoplePicker } from './people-picker';

/**
 * Splitting a bill: how many people (you included), each other person's name and share, and what is left as yours.
 * Changing the number of people splits it equally again; each share can then be changed by hand.
 */
export function SplitFields({
  rows,
  onRows,
  totalMinor,
  currency,
  known = [],
}: {
  rows: SplitRow[];
  onRows: (rows: SplitRow[]) => void;
  totalMinor: number | undefined;
  currency: string | undefined;
  known?: string[];
}) {
  const people = rows.length + 1;
  const others = rows.reduce((s, r) => s + (parseAmountToMinor(r.amount, currency) ?? 0), 0);
  const mine = totalMinor == null ? null : totalMinor - others;
  const set = (i: number, patch: Partial<SplitRow>) => onRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const resize = (n: number) => onRows(equalRows(rows, n, totalMinor));

  return (
    <View style={{ gap: 12 }}>
      <Field label="People, you included">
        <Row gap={8}>
          <Button size="sm" onPress={() => resize(people - 1)} disabled={people <= 2} accessibilityLabel="One person less">
            −
          </Button>
          <Text variant="bodyMedium" accessibilityLabel={`${people} people`}>
            {people}
          </Text>
          <Button size="sm" onPress={() => resize(people + 1)} disabled={people >= 31} accessibilityLabel="One person more">
            +
          </Button>
          <View style={{ flex: 1 }} />
          <Button size="sm" variant="ghost" onPress={() => resize(people)} disabled={!totalMinor}>
            Split equally
          </Button>
        </Row>
      </Field>
      {rows.map((r, i) => (
        <Row key={i} gap={8}>
          <View style={{ flex: 2 }}>
            <Input value={r.name} onChangeText={(name) => set(i, { name })} placeholder={`Person ${i + 2}`} accessibilityLabel={`Name of person ${i + 2}`} />
          </View>
          <View style={{ flex: 1 }}>
            <Input value={r.amount} onChangeText={(amount) => set(i, { amount })} keyboardType="decimal-pad" placeholder="Share" accessibilityLabel={`Share of person ${i + 2}`} />
          </View>
        </Row>
      ))}
      <PeoplePicker
        names={known.filter((n) => !rows.some((r) => r.name.trim().toLowerCase() === n.toLowerCase()))}
        label="Tap someone you already have to fill the next empty name"
        onPick={(n) => {
          const i = rows.findIndex((r) => !r.name.trim());
          if (i >= 0) set(i, { name: n });
        }}
      />
      {mine != null && currency ? (
        <Panel>
          <Row between>
            <Text variant="bodyMedium">Your share</Text>
            <Text variant="bodyMedium" tone={mine < 0 ? 'coral' : undefined}>
              {mine < 0 ? 'More than the bill' : formatMoney(mine, currency)}
            </Text>
          </Row>
        </Panel>
      ) : null}
      <Text variant="label" tone="muted">
        Only your share counts as spent. The others&apos; shares show in Owed to me until they pay you back.
      </Text>
    </View>
  );
}
