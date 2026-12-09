import { useMemo } from 'react';
import { useAuth } from '@clerk/expo';
import { createApiClient, type ApiClient } from '@life/api-client';
import { config } from './config';

/** Typed /api/v1 client that sends the signed-in user's Clerk session token. */
export function useApi(): ApiClient {
  const { getToken } = useAuth();
  return useMemo(() => createApiClient({ baseUrl: config.apiUrl, getToken: () => (config.devSkipAuth ? Promise.resolve(null) : getToken()) }), [getToken]);
}
