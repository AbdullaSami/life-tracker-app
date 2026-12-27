import { useLocalSearchParams } from 'expo-router';
import { DebtForm } from '@/components/money/debt-form';
import { QueryState } from '@/components/shell/query-state';
import { useDebt } from '@/lib/money';

export default function DebtSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const debt = useDebt(id);
  if (!debt.data) return <QueryState error={debt.error} onRetry={() => debt.refetch()} />;
  return <DebtForm debt={debt.data} />;
}
