import { ActivityIndicator, View } from 'react-native';
import { ApiError } from '@life/api-client';
import { Button, Empty, Panel } from '@/components/ui';
import { useTheme } from '@/theme';

/** Loading spinner or error panel for a query with no cached data yet. */
export function QueryState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { colors } = useTheme();
  if (!error) {
    return (
      <View style={{ paddingVertical: 40 }}>
        <ActivityIndicator color={colors.nile} accessibilityLabel="Loading" />
      </View>
    );
  }
  const message =
    error instanceof ApiError ? error.message : 'Could not reach the server. Check your connection; saved data shows once loaded once.';
  return (
    <Panel>
      <Empty>{message}</Empty>
      <Button onPress={onRetry}>Try again</Button>
    </Panel>
  );
}
