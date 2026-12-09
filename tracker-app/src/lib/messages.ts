/**
 * Portfolio messages for the iOS app (TanStack Query, cached on the device for offline use).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ContactMessage, ConvertMessageInput, MessageView } from '@life/domain';
import { useApi } from './api';

export const messageKeys = {
  all: ['messages'] as const,
  list: (view: MessageView, q: string) => ['messages', 'list', view, q] as const,
  counts: ['messages', 'counts'] as const,
  one: (id: string) => ['messages', 'one', id] as const,
};

export function useMessages(view: MessageView, q = '') {
  const api = useApi();
  return useQuery({ queryKey: messageKeys.list(view, q), queryFn: async () => (await api.messages.list({ view, q: q || undefined })).items });
}

export function useMessageCounts() {
  const api = useApi();
  return useQuery({ queryKey: messageKeys.counts, queryFn: () => api.messages.counts() });
}

/** One message: from any cached list first (opens instantly, offline too), then fresh from the server. */
export function useMessage(id: string | undefined) {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery({
    queryKey: messageKeys.one(id ?? ''),
    enabled: !!id,
    queryFn: () => api.messages.get(id!),
    initialData: () => {
      for (const [, list] of qc.getQueriesData<ContactMessage[]>({ queryKey: ['messages', 'list'] })) {
        const hit = list?.find((m) => m.id === id);
        if (hit) return hit;
      }
      return undefined;
    },
    initialDataUpdatedAt: 0, // still fetch the fresh copy
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: messageKeys.all }), qc.invalidateQueries({ queryKey: ['dashboard'] })]);
}

export function useSetMessageStatus() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, status }: { id: string; status: ContactMessage['status'] }) => api.messages.update(id, { status }), onSettled: invalidate });
}

export function useConvertMessage() {
  const api = useApi();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input?: Partial<ConvertMessageInput> }) => api.messages.convert(id, input),
    onSettled: () => Promise.all([invalidate(), qc.invalidateQueries({ queryKey: ['tasks'] })]),
  });
}
