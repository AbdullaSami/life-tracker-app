import { Platform } from 'react-native';

/**
 * Build-time config (EXPO_PUBLIC_* values are inlined by Metro).
 * Copy tracker-app/.env.example to tracker-app/.env.local.
 */
export const config = {
  /**
   * The Next.js app, e.g. https://life.yourdomain.dev (in development: your Mac's LAN address, e.g. http://192.168.1.20:3000).
   * The web build is served by the dashboard itself (at /app), so it calls the API on its own address.
   */
  apiUrl: Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000'),
  clerkPublishableKey: process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '',
  /**
   * Local testing only: skip sign-in, with the dashboard running DEV_SKIP_AUTH=1 (which works in
   * development only, so a deployed API still answers 401). scripts/build-web.mjs never sets it.
   */
  devSkipAuth: process.env.EXPO_PUBLIC_DEV_SKIP_AUTH === '1',
};
