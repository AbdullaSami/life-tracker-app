import { View } from 'react-native';
import { Button, Text } from '@/components/ui';

/** People you already have money with: one tap puts the name in, instead of typing it again. */
export function PeoplePicker({ names, onPick, label = 'Pick someone you already have' }: { names: string[]; onPick: (name: string) => void; label?: string }) {
  if (!names.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityLabel={label}>
        {names.slice(0, 12).map((n) => (
          <Button key={n} size="sm" variant="ghost" onPress={() => onPick(n)} accessibilityLabel={`Pick ${n}`}>
            {n}
          </Button>
        ))}
      </View>
    </View>
  );
}
