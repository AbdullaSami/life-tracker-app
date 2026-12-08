import { View } from 'react-native';
import { formatMoney, formatShortMonth, type SavingsGoal } from '@life/domain';
import { ProgressBar, Row, Text } from '@/components/ui';

export function goalLine(g: SavingsGoal): string {
  if (g.progressPercent >= 100) return 'Reached';
  if (!g.expectedFinishOn) return g.targetDate ? `Set a monthly amount to reach it by ${formatShortMonth(g.targetDate)}` : 'Set a monthly amount on the dashboard';
  if (g.neededMonthlyMinor && g.targetDate) {
    return `Reached by ${formatShortMonth(g.expectedFinishOn)}; ${formatMoney(g.neededMonthlyMinor, g.currency, { currency: false })} a month gets you there by ${formatShortMonth(g.targetDate)}`;
  }
  return `Reached by ${formatShortMonth(g.expectedFinishOn)} at ${formatMoney(g.monthlyMinor, g.currency)} a month`;
}

export function GoalRow({ goal }: { goal: SavingsGoal }) {
  return (
    <View style={{ gap: 8 }}>
      <Row between>
        <Text variant="bodyMedium">{goal.name}</Text>
        <Text variant="figure" tone="muted">
          {formatMoney(goal.savedMinor, goal.currency, { currency: false })} of {formatMoney(goal.targetMinor, goal.currency, { currency: false })}
        </Text>
      </Row>
      <ProgressBar share={goal.progressPercent} tone="brass" label={goal.name} />
      <Text variant="label" tone="muted">
        {goalLine(goal)}
      </Text>
    </View>
  );
}
