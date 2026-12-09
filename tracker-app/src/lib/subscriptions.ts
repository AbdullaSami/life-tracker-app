/**
 * Subscriptions and bills for the iOS app (TanStack Query, cached on the device for offline use).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { todayIn, type IsoDate, type MarkPaidInput, type Subscription, type SubscriptionInput, type SubscriptionPatch } from '@life/domain';
import { useApi } from './api';
import { moneyKeys } from './money';

export const subscriptionKeys = {
  all: ['subscriptions'] as const,
  list: ['subscriptions', 'list'] as const,
  overview: ['subscriptions', 'overview'] as const,
  payments: (id: string) => ['subscriptions', 'payments', id] as const,
};

/** Every subscription and bill, any status, soonest due first. */
export function useSubscriptions() {
  const api = useApi();
  return useQuery({ queryKey: subscriptionKeys.list, queryFn: async () => (await api.subscriptions.list()).items });
}

/** Totals, the next 30 days and recent payments. */
export function useSubscriptionsOverview() {
  const api = useApi();
  return useQuery({ queryKey: subscriptionKeys.overview, queryFn: () => api.subscriptions.upcoming(30) });
}

export function useSubscription(id: string | undefined) {
  const list = useSubscriptions();
  return { ...list, data: list.data?.find((s) => s.id === id) };
}

export function usePayments(id: string | undefined) {
  const api = useApi();
  return useQuery({ queryKey: subscriptionKeys.payments(id ?? ''), enabled: !!id, queryFn: async () => (await api.subscriptions.payments(id!)).items });
}

/** Today in the timezone the server words dates in (from the last overview), else the phone's. */
export function useToday(): IsoDate {
  const overview = useSubscriptionsOverview();
  const phone = todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);
  return overview.data && overview.data.today > phone ? overview.data.today : phone;
}

/** A payment changes due dates, totals, safe to spend and Home: refresh them all. */
function useInvalidate() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: subscriptionKeys.all }),
      qc.invalidateQueries({ queryKey: moneyKeys.all }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
}

export function useSaveSubscription() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SubscriptionInput | SubscriptionPatch }): Promise<Subscription> =>
      id ? api.subscriptions.update(id, input) : api.subscriptions.create(input as SubscriptionInput),
    onSettled: invalidate,
  });
}

export function useDeleteSubscription() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.subscriptions.remove(id), onSettled: invalidate });
}

export function useMarkPaid() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, input }: { id: string; input: MarkPaidInput }) => api.subscriptions.markPaid(id, input), onSettled: invalidate });
}

export function useUndoPayment() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, paymentId }: { id: string; paymentId: string }) => api.subscriptions.undoPayment(id, paymentId), onSettled: invalidate });
}

// ---------- Dates for the native pickers ----------
/** "2026-12-11" -> local midnight Date (for DateTimePicker) */
export const dateFromIso = (d: IsoDate) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
/** Local Date -> "2026-12-11" */
export const isoFromDate = (d: Date): IsoDate => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
