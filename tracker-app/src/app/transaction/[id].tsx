import { useLocalSearchParams } from 'expo-router';
import { TransactionForm } from '@/components/money/transaction-form';
import { QueryState } from '@/components/shell/query-state';
import { useTransaction } from '@/lib/money';

export default function EditTransactionSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tx = useTransaction(id);
  if (!tx.data) return <QueryState error={tx.error} onRetry={() => tx.refetch()} />;
  return <TransactionForm tx={tx.data} />;
}
