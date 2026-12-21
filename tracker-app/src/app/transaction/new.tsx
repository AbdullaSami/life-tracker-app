import { useLocalSearchParams } from 'expo-router';
import { TransactionForm } from '@/components/money/transaction-form';

/** Opens blank, or preset to a deposit or withdrawal for one bank account (from the accounts screen). */
export default function NewTransactionSheet() {
  const { move, bankId } = useLocalSearchParams<{ move?: string; bankId?: string }>();
  return <TransactionForm presetMove={move === 'deposit' || move === 'withdraw' ? move : undefined} presetBankId={bankId} />;
}
