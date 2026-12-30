import { useLocalSearchParams } from 'expo-router';
import { OwedForm } from '@/components/money/owed-form';
import { QueryState } from '@/components/shell/query-state';
import { useOwedItem } from '@/lib/money';

export default function OwedSheet() {
  const { expenseId, split } = useLocalSearchParams<{ expenseId: string; split?: string }>();
  const item = useOwedItem(expenseId);
  if (!item.data) return <QueryState error={item.error} onRetry={() => item.refetch()} />;
  return <OwedForm item={item.data} splitFirst={split === '1'} />;
}
