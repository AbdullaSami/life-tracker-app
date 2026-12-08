import type { ReactNode } from 'react';
import { View } from 'react-native';
import { BUDGET_WARNING_SHARE, formatDayMonth, formatMoney, type Direction, type StripDay } from '@life/domain';
import { useTheme } from '@/theme';
import { Text } from './text';

/** Money in: "+" in nile. Money out: "−" in ink. Transfers: muted, no sign. */
export function Amount({ minor, currency = 'EGP', direction }: { minor: number; currency?: string; direction: Direction }) {
  return (
    <Text variant="bodyMedium" tone={direction === 'in' ? 'nile' : direction === 'transfer' ? 'muted' : 'ink'} numberOfLines={1}>
      {formatMoney(minor, currency, { direction })}
    </Text>
  );
}

export function ProgressBar({
  share,
  tone = 'nile',
  label,
  budget,
}: {
  share: number;
  tone?: 'nile' | 'lapis' | 'brass' | 'coral';
  label?: string;
  budget?: boolean;
}) {
  const { colors } = useTheme();
  const value = Math.max(0, Math.min(100, Math.round(share)));
  const t = budget && value >= BUDGET_WARNING_SHARE ? 'coral' : tone;
  const track = t === 'lapis' ? colors.lapisTint : t === 'brass' ? colors.brassTint : colors.futureDay;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: value }}
      style={{ height: 6, borderRadius: 3, backgroundColor: track, overflow: 'hidden' }}
    >
      <View style={{ height: '100%', width: `${value}%`, backgroundColor: colors[t], borderRadius: 3 }} />
    </View>
  );
}

export function CategoryRow({ name, amount, share, budget }: { name: string; amount: string; share: number; budget?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text variant="bodyMedium" style={{ flexShrink: 1 }}>
          {name}
        </Text>
        <Text variant="figure" tone="muted">
          {amount}
        </Text>
      </View>
      <ProgressBar share={share} label={name} budget={budget} />
    </View>
  );
}

/** One bar per day. Under = nile, over = coral, today = brass outline, later = empty. */
export function MonthStrip({ days }: { days: Pick<StripDay, 'date' | 'state'>[] }) {
  const { colors } = useTheme();
  const under = days.filter((d) => d.state === 'under').length;
  const over = days.filter((d) => d.state === 'over').length;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`This month so far: under allowance on ${under} days, over on ${over} days`}
      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 3, paddingTop: 10 }}
    >
      {days.map((d) => (
        <View
          key={d.date}
          style={{
            width: 8,
            height: 40,
            borderRadius: 3,
            backgroundColor:
              d.state === 'under' ? colors.nile : d.state === 'over' ? colors.coral : d.state === 'today' ? colors.brassTint : colors.futureDay,
            borderWidth: d.state === 'today' ? 1.5 : 0,
            borderColor: colors.brass,
          }}
        />
      ))}
    </View>
  );
}

export function MonthStripLabels({ days }: { days: Pick<StripDay, 'date' | 'state'>[] }) {
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return null;
  const under = days.filter((d) => d.state === 'under').length;
  const over = days.filter((d) => d.state === 'over').length;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Text variant="caption" tone="muted">
        {formatDayMonth(first.date)}
      </Text>
      <Text variant="caption" tone="muted">
        {under + over === 0 ? 'First day of the month' : `${over} days over, ${under} under`}
      </Text>
      <Text variant="caption" tone="muted">
        {formatDayMonth(last.date)}
      </Text>
    </View>
  );
}

/** "Safe to spend today" with the big figure and its note. Children go under the note (month strip). */
export function Allowance({ amountMajor, currency = 'EGP', note, children }: { amountMajor: number; currency?: string; note?: string; children?: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodyMedium" tone="muted">
        Safe to spend today
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }} accessible accessibilityLabel={`Safe to spend today: ${amountMajor} ${currency}`}>
        <Text variant="display">{amountMajor.toLocaleString('en-US')}</Text>
        <Text variant="section" tone="muted">
          {currency}
        </Text>
      </View>
      {note ? (
        <Text variant="label" tone="muted">
          {note}
        </Text>
      ) : null}
      {children}
    </View>
  );
}
