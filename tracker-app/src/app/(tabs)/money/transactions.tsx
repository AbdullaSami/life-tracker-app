import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ActionSheetIOS } from '@/lib/dialogs';
import { Empty, Input, Text } from '@/components/ui';
import { TransactionItem } from '@/components/money/transaction-item';
import { QueryState } from '@/components/shell/query-state';
import { accountLabel, useAccounts, useBanks, useCategories, useTransactions } from '@/lib/money';
import { makeStyles, screenPadding, useTheme } from '@/theme';

/** All transactions: search, filter by account or category, scroll to load older. */
export default function TransactionsScreen() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  // Opened from an account on the Accounts screen: start filtered to it
  const params = useLocalSearchParams<{ accountId?: string }>();
  const [accountId, setAccountId] = useState<string | undefined>(params.accountId);
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const accounts = useAccounts();
  const banks = useBanks().data;
  const categories = useCategories();
  const list = useTransactions({ q: query || undefined, accountId, categoryId, limit: 30 });
  const { colors } = useTheme();
  const s = useStyles();

  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);

  function pick<T extends { id: string }>(title: string, items: T[], label: (i: T) => string, set: (id: string | undefined) => void) {
    ActionSheetIOS.showActionSheetWithOptions({ title, options: ['All', ...items.map(label), 'Cancel'], cancelButtonIndex: items.length + 1 }, (i) => {
      if (i === 0) set(undefined);
      else if (i <= items.length) set(items[i - 1]!.id);
    });
  }

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const account = accounts.data?.find((a) => a.id === accountId);
  const category = categories.data?.find((c) => c.id === categoryId);

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: screenPadding.horizontal, paddingBottom: screenPadding.bottom }}
      data={items}
      keyExtractor={(t) => t.id}
      ListHeaderComponent={
        <View style={{ gap: 12, paddingVertical: 8 }}>
          <Input placeholder="Search merchant or note" value={q} onChangeText={setQ} clearButtonMode="while-editing" returnKeyType="search" accessibilityLabel="Search" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <FilterPill label={account ? accountLabel(account, banks) : 'All accounts'} active={!!account} onPress={() => pick('Account', accounts.data ?? [], (a) => accountLabel(a, banks), setAccountId)} />
            <FilterPill label={category?.name ?? 'All categories'} active={!!category} onPress={() => pick('Category', categories.data ?? [], (c) => c.name, setCategoryId)} />
          </View>
        </View>
      }
      renderItem={({ item, index }) => (
        <View style={[s.item, index === 0 && s.first, index === items.length - 1 && s.last, index > 0 && s.divider]}>
          <TransactionItem tx={item} accounts={accounts.data} categories={categories.data} />
        </View>
      )}
      ListEmptyComponent={list.isPending ? <QueryState error={list.error} onRetry={() => list.refetch()} /> : <Empty>No transactions match.</Empty>}
      onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
      onEndReachedThreshold={0.5}
      ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator style={{ padding: 16 }} color={colors.nile} /> : undefined}
      refreshing={list.isRefetching && !list.isFetchingNextPage}
      onRefresh={() => list.refetch()}
      keyboardDismissMode="on-drag"
    />
  );
}

function FilterPill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const s = useStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Filter: ${label}`} style={({ pressed }) => [s.pill, active && s.pillActive, pressed && { opacity: 0.7 }]}>
      <Text variant="figure" tone={active ? 'nile' : 'ink'} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  item: { backgroundColor: c.surface, paddingHorizontal: 16 },
  first: { borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingTop: 6 },
  last: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14, paddingBottom: 6 },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
  pill: { flexShrink: 1, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line },
  pillActive: { backgroundColor: c.nileTint, borderColor: c.nile },
}));
