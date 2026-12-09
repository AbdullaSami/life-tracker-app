import { route } from "@/lib/api";
import { sendSubscriptionAlerts } from "@/lib/subscriptions";

/**
 * Vercel Cron, once a day (see vercel.json): bill and trial reminders 3 days ahead.
 * Exchange rates join this job in phase 8.
 */
export const GET = route({ cron: true }, {}, async () => ({ subscriptions: await sendSubscriptionAlerts() }));
