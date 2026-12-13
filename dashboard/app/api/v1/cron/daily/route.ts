import { route } from "@/lib/api";
import { sendLearningNudge } from "@/lib/learning";
import { backfillInstapayFees, refreshRates } from "@/lib/money";
import { sendSubscriptionAlerts } from "@/lib/subscriptions";

/**
 * Vercel Cron, once a day at 05:00 UTC (07:00 in Cairo; see vercel.json):
 * today's exchange rates, bill and trial reminders 3 days ahead, the learning nudge, and any
 * missing InstaPay fees (transfers saved before fees were recorded, or a fee that failed to save).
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
    instapayFees: await step(backfillInstapayFees),
  };
});
