import { View } from 'react-native';
import { changeTitle, DUPLICATE_WINDOW_HOURS, formatDayTime, snapshotLine, type Account, type Category } from '@life/domain';
import { Alert } from '@/lib/dialogs';
import { Button, Panel, Section, Text } from '@/components/ui';
import { historyLookups, useBanks, useDeletedTransactions, useDismissDuplicate, usePossibleDuplicates, useUndoChange } from '@/lib/money';
import { TransactionItem } from './transaction-item';

/** Saved pairs that look like the same money. Tap one to fix or delete it, or say they're fine. */
export function PossibleDuplicates({ accounts, categories }: { accounts?: Account[]; categories?: Category[] }) {
  const pairs = usePossibleDuplicates().data ?? [];
  const dismiss = useDismissDuplicate();
  if (!pairs.length) return null;
  return (
    <Section title="Possible duplicates">
      <Text variant="label" tone="muted">
        {`Same amount on the same account, within ${DUPLICATE_WINDOW_HOURS} hours. Tap one to fix or delete it.`}
      </Text>
      {pairs.map((p) => (
        <Panel key={`${p.a.id}|${p.b.id}`} list>
          <TransactionItem tx={p.a} accounts={accounts} categories={categories} />
          <TransactionItem tx={p.b} accounts={accounts} categories={categories} />
          <View style={{ paddingVertical: 8, alignItems: 'flex-start' }}>
            <Button
              size="sm"
              variant="ghost"
              disabled={dismiss.isPending}
              onPress={() => dismiss.mutate({ a: p.a.id, b: p.b.id }, { onError: (e) => Alert.alert('Could not save', e.message) })}
            >
              Not a duplicate
            </Button>
          </View>
        </Panel>
      ))}
    </Section>
  );
}

/** Transactions deleted in the last 30 days, with Restore. */
export function RecentlyDeleted({ accounts, categories }: { accounts?: Account[]; categories?: Category[] }) {
  const deleted = useDeletedTransactions().data ?? [];
  const undo = useUndoChange();
  const lookups = historyLookups(accounts, useBanks().data, categories);
  if (!deleted.length) return null;
  return (
    <Section title="Recently deleted">
      <Panel list>
        {deleted.map((c) => (
          <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="label">{c.before ? snapshotLine(c.before, lookups) : 'Transaction'}</Text>
              <Text variant="label" tone="muted">{`${changeTitle(c)}, ${formatDayTime(c.changedAt)}`}</Text>
            </View>
            <Button size="sm" variant="ghost" disabled={undo.isPending} onPress={() => undo.mutate(c.id, { onError: (e) => Alert.alert('Could not restore', e.message) })}>
              Restore
            </Button>
          </View>
        ))}
      </Panel>
    </Section>
  );
}
