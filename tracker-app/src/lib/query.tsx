import type { ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, focusManager } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { AppState, Platform } from 'react-native';
import { ApiError } from '@life/api-client';
import type { TransactionInput } from '@life/domain';
import { useApi } from './api';

const DAY = 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep cached data for a week so screens open offline with the last known values.
      gcTime: 7 * DAY,
      staleTime: 30 * 1000,
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      networkMode: 'offlineFirst',
    },
    mutations: { networkMode: 'offlineFirst', gcTime: 7 * DAY },
  },
});

const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'life-query-cache' });

// Refetch when the app comes back to the foreground.
AppState.addEventListener('change', (state) => {
  if (Platform.OS !== 'web') focusManager.setFocused(state === 'active');
});

export function QueryProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  // Mutations that may be queued offline need their function registered by key,
  // so they can resume after the app restarts.
  queryClient.setMutationDefaults(['money', 'transactions', 'create'], {
    mutationFn: (input: TransactionInput) => api.transactions.create(input),
    retry: 3,
  });

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: 7 * DAY, buster: 'v1' }}
      onSuccess={() => queryClient.resumePausedMutations().then(() => queryClient.invalidateQueries())}
    >
      {children}
    </PersistQueryClientProvider>
  );
}

/** Clear the on-device cache (on sign out). */
export async function clearQueryCache() {
  queryClient.clear();
  await persister.removeClient();
}
