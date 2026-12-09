import { route } from "@/lib/api";
import { refreshRates } from "@/lib/money";

/** Fetch today's rates now (the daily cron does this too). Rates you set by hand are kept. */
export const POST = route({ user: true }, {}, () => refreshRates());
