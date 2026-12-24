import { View } from 'react-native';
import { router } from 'expo-router';
import { changeLines, changeTitle, formatDayTime, type TransactionChange } from '@life/domain';
import { Alert } from '@/lib/dialogs';
import { Button, Panel, Text } from '@/components/ui';
import { historyLookups, useAccounts, useBanks, useCategories, useTransactionHistory, useUndoChange } from '@/lib/money';
import { useProjects } from '@/lib/tasks';

/** Every add, edit, delete and restore of a transaction, newest first, with Undo where it still applies. */
export function TransactionHistory({ transactionId }: { transactionId: string }) {
  const history = useTransactionHistory(transactionId);
  const undo = useUndoChange();
  const lookups = historyLookups(useAccounts().data, useBanks().data, useCategories().data, useProjects().data);

  function confirmUndo(c: TransactionChange) {
    const what = c.action === 'create' ? 'This deletes the transaction. You can restore it after.' : c.action === 'delete' ? 'This brings the transaction back.' : 'This puts back how it was before this change.';
    Alert.alert(`Undo "${changeTitle(c)}"?`, what, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: c.action === 'delete' ? 'Restore' : 'Undo',
        onPress: () =>
          undo.mutate(c.id, {
            onSuccess: () => router.back(),
            onError: (e) => Alert.alert('Could not undo', e.message),
          }),
      },
    ]);
  }

  const items = history.data ?? [];
  return (
    <View style={{ gap: 12 }}>
      <Text variant="section" accessibilityRole="header">
        History
      </Text>
      <Panel list>
        {items.length === 0 ? (
          <Text variant="label" tone="muted" style={{ paddingVertical: 12 }}>
            {history.isPending ? 'Loading…' : history.error ? 'Could not load the history. Pull to refresh and try again.' : 'No changes recorded since history was turned on.'}
          </Text>
        ) : (
          items.map((c) => (
            <View key={c.id} style={{ paddingVertical: 12, gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyMedium">{changeTitle(c)}</Text>
                  <Text variant="label" tone="muted">
                    {formatDayTime(c.changedAt)}
                    {c.undoneAt ? ' · undone' : ''}
                  </Text>
                </View>
                {c.canUndo ? (
                  <Button size="sm" variant="ghost" onPress={() => confirmUndo(c)} disabled={undo.isPending}>
                    {c.action === 'delete' ? 'Restore' : 'Undo'}
                  </Button>
                ) : null}
              </View>
              {changeLines(c, lookups).map((l) => (
                <Text key={l} variant="label">
                  {l}
                </Text>
              ))}
            </View>
          ))
        )}
      </Panel>
    </View>
  );
}
