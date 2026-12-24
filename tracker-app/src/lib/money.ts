/**
 * Money data for the iOS app (TanStack Query). Cached on the device, so screens open offline.
 * Creating a transaction offline is queued and sent when the phone is back online
 * (see the mutation defaults in lib/query.tsx).
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Account, Bank, Category, Transaction, TransactionInput, TransactionPatch, TransactionQuery } from '@life/domain';
import { useApi } from './api';

export const moneyKeys = {
  all: ['money'] as const,
  summary: (month?: string) => ['money', 'summary', month ?? 'current'] as const,
  safeToSpend: ['money', 'safe-to-spend'] as const,
  transactions: (q: Omit<TransactionQuery, 'cursor'>) => ['money', 'transactions', q] as const,
  transaction: (id: string) => ['money', 'transaction', id] as const,
  accounts: ['money', 'accounts'] as const,
  banks: ['money', 'banks'] as const,
  categories: ['money', 'categories'] as const,
  budgets: (month?: string) => ['money', 'budgets', month ?? 'current'] as const,
  savingsGoals: ['money', 'savings-goals'] as const,
  createTransaction: ['money', 'transactions', 'create'] as const,
  settleable: (include?: string) => ['money', 'settleable', include ?? 'none'] as const,
};

export function useMoneySummary(month?: string) {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.summary(month), queryFn: () => api.moneySummary(month) });
}

export function useBanks() {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.banks, queryFn: async () => (await api.banks.list()).items, staleTime: 30 * 60_000 });
}

export function useSafeToSpend() {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.safeToSpend, queryFn: () => api.safeToSpend() });
}

export function useAccounts() {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.accounts, queryFn: async () => (await api.accounts.list()).items, staleTime: 5 * 60_000 });
}

export function useCategories() {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.categories, queryFn: async () => (await api.categories.list()).items, staleTime: 5 * 60_000 });
}

export function useBudgets(month?: string) {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.budgets(month), queryFn: async () => (await api.budgets.list(month)).items });
}

export function useSavingsGoals() {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.savingsGoals, queryFn: async () => (await api.savingsGoals.list()).items });
}

export function useTransactions(q: Omit<TransactionQuery, 'cursor'> = {}) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: moneyKeys.transactions(q),
    queryFn: ({ pageParam }) => api.transactions.list({ ...q, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Expenses an income can settle (not fully paid back yet), plus `include`: the one it already points at. */
export function useSettleableExpenses(include: string | undefined, enabled: boolean) {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.settleable(include), enabled, queryFn: async () => (await api.transactions.settleable(include)).items });
}

/** A transaction from any cached list, else fetched. */
export function useTransaction(id: string | undefined) {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: moneyKeys.transaction(id ?? ''),
    enabled: !!id,
    queryFn: () => api.transactions.get(id!),
    initialData: () => {
      for (const [, data] of qc.getQueriesData<{ pages: { items: Transaction[] }[] }>({ queryKey: ['money', 'transactions'] })) {
        const hit = data?.pages?.flatMap((p) => p.items).find((t) => t.id === id);
        if (hit) return hit;
      }
      return undefined;
    },
  });
}

function useInvalidateMoney() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: moneyKeys.all }), qc.invalidateQueries({ queryKey: ['dashboard'] })]);
}

export function useCreateTransaction() {
  const invalidate = useInvalidateMoney();
  // mutationFn comes from the defaults so a queued (offline) create can resume after a restart.
  return useMutation<Transaction, Error, TransactionInput>({ mutationKey: moneyKeys.createTransaction, onSettled: invalidate });
}

export function useUpdateTransaction() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ id, patch }: { id: string; patch: TransactionPatch }) => api.transactions.update(id, patch), onSettled: invalidate });
}

export function useDeleteTransaction() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: (id: string) => api.transactions.remove(id), onSettled: invalidate });
}

// ---------- Labels ----------
/** Short bank name: "CIB", or its SMS sender for long names ("NBE"). */
export function bankShort(b: Bank | undefined): string | undefined {
  if (!b) return undefined;
  return b.name.length <= 4 ? b.name : (b.smsSenders.find((s) => s.length <= 4) ?? b.name);
}

/** "CIB ••4417" (as in the design), else "Savings ••0921", "Cash". */
export function accountLabel(a: Account | undefined, banks?: Bank[]): string {
  if (!a) return 'Account';
  const bank = bankShort(banks?.find((b) => b.id === a.bankId));
  if (bank && a.last4) return `${bank} ••${a.last4}`;
  return a.last4 ? `${a.name} ••${a.last4}` : a.name;
}

export function accountChip(a: Account | undefined, banks?: Bank[]): string {
  if (!a) return '?';
  if (a.kind === 'cash') return 'Cash';
  return bankShort(banks?.find((b) => b.id === a.bankId)) ?? a.name.split(/\s+/)[0]!.slice(0, 4);
}

export const sourceLabel: Record<Transaction['source'], string> = {
  sms: 'from SMS',
  manual: 'added by hand',
  shortcut: 'from Shortcut',
  import: 'imported',
};

export function categoryName(categories: Category[] | undefined, id: string | null): string | undefined {
  return id ? categories?.find((c) => c.id === id)?.name : undefined;
}
