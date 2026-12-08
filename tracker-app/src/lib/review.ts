import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReviewAction, SmsMessage } from '@life/domain';
import { useApi } from './api';
import { moneyKeys } from './money';

export const reviewKeys = { inbox: ['review-inbox'] as const };

/** Bank messages waiting for review (newest first). */
export function useReviewInbox() {
  const api = useApi();
  return useQuery({ queryKey: reviewKeys.inbox, queryFn: async () => (await api.reviewInbox.list()).items });
}

export function useReviewMessage(id: string | undefined) {
  const inbox = useReviewInbox();
  return { ...inbox, data: inbox.data?.find((m) => m.id === id) };
}

/** Confirm (optionally edited) or ignore a waiting message. Removes it from the list right away. */
export function useResolveReview() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: ReviewAction }) => api.reviewInbox.resolve(id, action),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ queryKey: reviewKeys.inbox });
      const before = qc.getQueryData<SmsMessage[]>(reviewKeys.inbox);
      qc.setQueryData<SmsMessage[]>(reviewKeys.inbox, (list) => list?.filter((m) => m.id !== id));
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(reviewKeys.inbox, ctx.before),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: reviewKeys.inbox });
      qc.invalidateQueries({ queryKey: moneyKeys.all });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
