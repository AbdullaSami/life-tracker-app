import { useLocalSearchParams } from 'expo-router';
import { TransactionForm } from '@/components/money/transaction-form';
import { QueryState } from '@/components/shell/query-state';
import { Empty } from '@/components/ui';
import { useReviewMessage } from '@/lib/review';

/** Edit a waiting bank message before saving it. */
export default function ReviewEditSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const message = useReviewMessage(id);
  if (message.isPending) return <QueryState error={message.error} onRetry={() => message.refetch()} />;
  if (!message.data) return <Empty>This message was already handled.</Empty>;
  return <TransactionForm review={message.data} />;
}
