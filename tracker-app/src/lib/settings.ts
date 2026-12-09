/**
 * Settings for the iOS app: notification switches and API keys for Shortcuts.
 * Banks, currencies and exports are managed on the web dashboard.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiKeyInput, NotificationModule, Settings } from '@life/domain';
import { useApi } from './api';

export const settingsKeys = {
  settings: ['settings'] as const,
  apiKeys: ['api-keys'] as const,
};

export function useSettings() {
  const api = useApi();
  return useQuery({ queryKey: settingsKeys.settings, queryFn: () => api.settings.get() });
}

/** Flips one module's pushes; the switch moves at once and rolls back if the save fails. */
export function useSetNotification() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ module, on }: { module: NotificationModule; on: boolean }) => api.settings.update({ notifications: { [module]: on } }),
    onMutate: async ({ module, on }) => {
      await qc.cancelQueries({ queryKey: settingsKeys.settings });
      const before = qc.getQueryData<Settings>(settingsKeys.settings);
      if (before) qc.setQueryData<Settings>(settingsKeys.settings, { ...before, notifications: { ...before.notifications, [module]: on } });
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(settingsKeys.settings, ctx.before);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: settingsKeys.settings }),
  });
}

export function useApiKeys() {
  const api = useApi();
  return useQuery({ queryKey: settingsKeys.apiKeys, queryFn: async () => (await api.apiKeys.list()).items });
}

/** The response holds the secret: it is shown once and never stored on the phone. */
export function useCreateApiKey() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: ApiKeyInput) => api.apiKeys.create(input), onSettled: () => qc.invalidateQueries({ queryKey: settingsKeys.apiKeys }) });
}

export function useRevokeApiKey() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => api.apiKeys.revoke(id), onSettled: () => qc.invalidateQueries({ queryKey: settingsKeys.apiKeys }) });
}
