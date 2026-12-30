/**
 * Money data for the iOS app (TanStack Query). Cached on the device, so screens open offline.
 * Creating a transaction offline is queued and sent when the phone is back online
 * (see the mutation defaults in lib/query.tsx).
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Account, Bank, Category, DebtInput, DebtLinkInput, DebtMoveInput, DebtPatch, DuplicateCheck, HistoryLookups, OwedClosure, OwedInput, OwedLinkInput, OwedPaybackInput, Project, SplitInput, Transaction, TransactionInput, TransactionPatch, TransactionQuery } from '@life/domain';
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
  duplicates: ['money', 'duplicates'] as const,
  deleted: ['money', 'deleted'] as const,
  history: (id: string) => ['money', 'history', id] as const,
  owed: ['money', 'owed'] as const,
  owedItem: (expenseId: string) => ['money', 'owed', expenseId] as const,
  debts: ['money', 'debts'] as const,
  debt: (id: string) => ['money', 'debts', id] as const,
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

// ---------- Duplicates and history ----------
/**
 * Saved transactions that look like the same money as one about to be saved. Never blocks a save: offline,
 * or when the check takes over 5 seconds, it answers "none".
 */
export function useCheckDuplicates() {
  const api = useApi();
  return async (check: DuplicateCheck): Promise<Transaction[]> => {
    try {
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000));
      const res = await Promise.race([api.transactions.checkDuplicates(check), timeout]);
      return res?.items ?? [];
    } catch {
      return [];
    }
  };
}

/** Pairs of saved transactions that look like the same money (last 60 days). */
export function usePossibleDuplicates() {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.duplicates, queryFn: async () => (await api.transactions.duplicates()).items });
}

export function useDismissDuplicate() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (pair: { a: string; b: string }) => api.transactions.dismissDuplicate(pair), onSettled: () => qc.invalidateQueries({ queryKey: moneyKeys.duplicates }) });
}

/** Deleted in the last 30 days and not restored. */
export function useDeletedTransactions() {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.deleted, queryFn: async () => (await api.transactions.deleted()).items });
}

export function useTransactionHistory(id: string | undefined) {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.history(id ?? ''), enabled: !!id, queryFn: async () => (await api.transactions.history(id!)).items });
}

/** Undo one change in a transaction's history (restores a deleted one). */
export function useUndoChange() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: (changeId: string) => api.transactions.undo(changeId), onSettled: invalidate });
}

// ---------- Cash check ----------
/** The gap between an account's balance and the cash you counted, with likely causes. Reads only. */
export function useCheckReconcile() {
  const api = useApi();
  return useMutation({ mutationFn: ({ accountId, countedMinor }: { accountId: string; countedMinor: number }) => api.accounts.checkReconcile(accountId, { countedMinor }) });
}

/** Record a balance adjustment so the balance equals what you counted. */
export function useReconcile() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: ({ accountId, countedMinor, note }: { accountId: string; countedMinor: number; note: string | null }) => api.accounts.reconcile(accountId, { countedMinor, note }),
    onSettled: invalidate,
  });
}

/** Names for history and duplicate lines. */
export function historyLookups(accounts: Account[] | undefined, banks: Bank[] | undefined, categories?: Category[], projects?: Project[]): HistoryLookups {
  return {
    account: (id) => {
      const a = accounts?.find((x) => x.id === id);
      return a ? accountLabel(a, banks) : undefined;
    },
    category: (id) => categories?.find((c) => c.id === id)?.name,
    project: (id) => projects?.find((p) => p.id === id)?.name,
  };
}

// ---------- Owed to me ----------
/** Expenses you paid for someone else: still owed, closed, and ones money came back for that you never marked. */
export function useOwed() {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.owed, queryFn: () => api.owed.list() });
}

/** One expense, marked or not. Starts from the list when it is cached. */
export function useOwedItem(expenseId: string | undefined) {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: moneyKeys.owedItem(expenseId ?? ''),
    enabled: !!expenseId,
    queryFn: () => api.owed.get(expenseId!),
    initialData: () => {
      const list = qc.getQueryData<Awaited<ReturnType<typeof api.owed.list>>>(moneyKeys.owed);
      return list ? [...list.open, ...list.unmarked, ...list.closed].find((i) => i.expense.id === expenseId) : undefined;
    },
  });
}

export function useSetOwed() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ expenseId, input }: { expenseId: string; input: OwedInput }) => api.owed.set(expenseId, input), onSettled: invalidate });
}

/** Split the bill between people, you included: each other person's name and share. */
export function useSplitOwed() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ expenseId, input }: { expenseId: string; input: SplitInput }) => api.owed.split(expenseId, input), onSettled: invalidate });
}

/** Settled outside the app or forgiven, or open again (null). */
export function useCloseOwed() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ expenseId, closed }: { expenseId: string; closed: OwedClosure | null }) => api.owed.close(expenseId, { closed }), onSettled: invalidate });
}

/** Money someone gave back: income into an account, pointed at the expense ({ settle } marks the rest settled). */
export function usePayBackOwed() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ expenseId, input }: { expenseId: string; input: OwedPaybackInput }) => api.owed.payBack(expenseId, input), onSettled: invalidate });
}

/** Money already recorded that could be what came back for this expense (loaded when asked). */
export function usePaybackCandidates(expenseId: string, enabled: boolean) {
  const api = useApi();
  return useQuery({ queryKey: ['money', 'owed', expenseId, 'candidates'], enabled, queryFn: () => api.owed.linkCandidates(expenseId) });
}

/** Money already recorded paid back (part of) an expense: no new money is recorded. */
export function useLinkOwedPayback() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ expenseId, input }: { expenseId: string; input: OwedLinkInput }) => api.owed.link(expenseId, input), onSettled: invalidate });
}

/** That money did not pay this expense back: it stays recorded. */
export function useUnlinkOwedPayback() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ expenseId, transactionId }: { expenseId: string; transactionId: string }) => api.owed.unlink(expenseId, transactionId), onSettled: invalidate });
}

export function useRemoveOwed() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: (expenseId: string) => api.owed.remove(expenseId), onSettled: invalidate });
}

// ---------- I owe ----------
/** Money you borrowed: still to pay back (per loan and per person), and loans already closed. */
export function useDebts() {
  const api = useApi();
  return useQuery({ queryKey: moneyKeys.debts, queryFn: () => api.debts.list() });
}

/** One loan. Starts from the list when it is cached. */
export function useDebt(id: string | undefined) {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: moneyKeys.debt(id ?? ''),
    enabled: !!id,
    queryFn: () => api.debts.get(id!),
    initialData: () => {
      const list = qc.getQueryData<Awaited<ReturnType<typeof api.debts.list>>>(moneyKeys.debts);
      return list ? [...list.open, ...list.closed].find((d) => d.id === id) : undefined;
    },
  });
}

export function useCreateDebt() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: (input: DebtInput) => api.debts.create(input), onSettled: invalidate });
}

/** Rename, change the note, settle or forgive by hand, or open again (closed: null). */
export function useUpdateDebt() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ id, input }: { id: string; input: DebtPatch }) => api.debts.update(id, input), onSettled: invalidate });
}

/** Pay back (repay) or borrow more on a loan. */
export function useDebtMove() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: ({ id, kind, input }: { id: string; kind: 'repay' | 'borrow'; input: DebtMoveInput }) => (kind === 'repay' ? api.debts.repay(id, input) : api.debts.borrow(id, input)),
    onSettled: invalidate,
  });
}

/** Money already recorded that could be a repayment on this loan (loaded when asked). */
export function useRepaymentCandidates(id: string, enabled: boolean) {
  const api = useApi();
  return useQuery({ queryKey: ['money', 'debts', id, 'candidates'], enabled, queryFn: () => api.debts.linkCandidates(id) });
}

/** Money already recorded paid back (part of) a loan: no new money is recorded. */
export function useLinkRepayment() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ id, input }: { id: string; input: DebtLinkInput }) => api.debts.link(id, input), onSettled: invalidate });
}

/** That money did not pay back the loan: it stays recorded, as an ordinary expense again. */
export function useUnlinkRepayment() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: ({ id, transactionId }: { id: string; transactionId: string }) => api.debts.unlink(id, transactionId), onSettled: invalidate });
}

export function useRemoveDebt() {
  const api = useApi();
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: (id: string) => api.debts.remove(id), onSettled: invalidate });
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
