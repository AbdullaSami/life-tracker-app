import { router } from 'expo-router';
import { formatDayTime, formatMoney, paidBackText, type Account, type Category, type Transaction } from '@life/domain';
import { TransactionRow } from '@/components/ui';
import { accountChip, accountLabel, categoryName, sourceLabel, useBanks } from '@/lib/money';

/** One transaction as a TransactionRow: "CIB ••4417 · from SMS · 13:42". Tap to edit. */
export function TransactionItem({ tx, accounts, categories }: { tx: Transaction; accounts?: Account[]; categories?: Category[] }) {
  const banks = useBanks().data;
  const from = accounts?.find((a) => a.id === tx.accountId);
  const to = tx.transferAccountId ? accounts?.find((a) => a.id === tx.transferAccountId) : undefined;
  const title = tx.merchant ?? (tx.direction === 'transfer' ? `Transfer to ${to?.name ?? 'account'}` : (tx.note ?? categoryName(categories, tx.categoryId) ?? 'Expense'));
  const when = formatDayTime(tx.occurredAt);
  // An expense someone paid you back for, and income that pays one back
  const settled = tx.direction === 'out' ? paidBackText(tx) : tx.settles ? `Pays back ${tx.settles.merchant ?? tx.settles.note ?? 'an expense'}` : null;
  const meta = [to ? `${accountLabel(from, banks)} → ${accountLabel(to, banks)}` : accountLabel(from, banks), tx.isAdjustment ? 'Adjustment, not counted as income or spending' : tx.debtId ? (tx.direction === 'in' ? 'Borrowed, not income' : tx.linkAmountMinor ? `${formatMoney(tx.linkAmountMinor, tx.currency)} paid back a loan` : 'Paid back a loan, not spending') : sourceLabel[tx.source], when, settled].filter(Boolean).join(' · ');
  return (
    <TransactionRow
      merchant={title}
      meta={meta}
      minor={tx.amountMinor}
      currency={tx.currency}
      direction={tx.direction}
      logo={{ label: accountChip(from, banks), tone: tx.direction === 'in' ? 'nile' : from?.kind === 'cash' ? 'neutral' : 'lapis' }}
      onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })}
    />
  );
}
