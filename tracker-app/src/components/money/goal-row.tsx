import { View } from 'react-native';
import { describeGoal, formatMoney, type SavingsGoal } from '@life/domain';
import { ProgressBar, Row, Text } from '@/components/ui';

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
        {describeGoal(goal)}
      </Text>
    </View>
  );
}
