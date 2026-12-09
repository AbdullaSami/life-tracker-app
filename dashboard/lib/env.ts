import "server-only";

/**
 * Server environment. Each value is read when first used, so a missing variable
 * fails the request that needs it (with a clear message) instead of the whole build.
 */
function required(name: string) {
  return () => {
    const v = process.env[name];
    if (!v) throw new Error(`Missing environment variable ${name}. See dashboard/.env.example.`);
    return v;
  };
}

function optional(name: string) {
  return () => process.env[name] || undefined;
}

export const env = {
  DATABASE_URL: required("DATABASE_URL"),
  /** 32 bytes, base64. Encrypts bank account numbers. Generate: openssl rand -base64 32 */
  ENCRYPTION_KEY: required("ENCRYPTION_KEY"),
  /** Vercel Cron sends "Authorization: Bearer <CRON_SECRET>". */
  CRON_SECRET: required("CRON_SECRET"),
  TURNSTILE_SECRET_KEY: required("TURNSTILE_SECRET_KEY"),
  /** Optional: only this Clerk user may use the app (sign-up is also off in Clerk). */
  OWNER_USER_ID: optional("OWNER_USER_ID"),
  BLOB_READ_WRITE_TOKEN: optional("BLOB_READ_WRITE_TOKEN"),
  /** Web push (the web app on the iPhone Home Screen). Generate with: npx web-push generate-vapid-keys */
  VAPID_PUBLIC_KEY: optional("VAPID_PUBLIC_KEY"),
  VAPID_PRIVATE_KEY: optional("VAPID_PRIVATE_KEY"),
  /** "mailto:" address or https URL Apple and Google can contact; defaults to the app's own URL. */
  VAPID_SUBJECT: optional("VAPID_SUBJECT"),
  /** Optional: Expo access token, when "enhanced push security" is on for the Expo project. */
  EXPO_ACCESS_TOKEN: optional("EXPO_ACCESS_TOKEN"),
};
