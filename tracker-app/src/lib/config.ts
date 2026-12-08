/**
 * Build-time config (EXPO_PUBLIC_* values are inlined by Metro).
 * Copy tracker-app/.env.example to tracker-app/.env.local.
 */
export const config = {
  /** The Next.js app, e.g. https://life.yourdomain.dev (in development: your Mac's LAN address, e.g. http://192.168.1.20:3000) */
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000',
  clerkPublishableKey: process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '',
};
