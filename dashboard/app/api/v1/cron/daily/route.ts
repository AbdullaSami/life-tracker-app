import { route } from "@/lib/api";
import { sendLearningNudge } from "@/lib/learning";
import { refreshRates } from "@/lib/money";
import { sendSubscriptionAlerts } from "@/lib/subscriptions";

/**
 * Vercel Cron, once a day at 05:00 UTC (07:00 in Cairo; see vercel.json):
 * today's exchange rates, bill and trial reminders 3 days ahead, and the learning nudge.
 * Each step runs even when another fails; the result says what happened.
 */
export const GET = route({ cron: true }, {}, async () => {
  const step = async <T,>(fn: () => Promise<T>): Promise<T | { error: string }> => {
    try {
      return await fn();
    } catch (err) {
      console.error(err);
      return { error: err instanceof Error ? err.message : "failed" };
    }
  };
  return {
    rates: await step(refreshRates),
    subscriptions: await step(sendSubscriptionAlerts),
    learning: await step(sendLearningNudge),
  };
});
