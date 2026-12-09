import { route } from "@/lib/api";
import { sendDueReminders } from "@/lib/reminders";

/** Vercel Cron, every 15 minutes (see vercel.json): push the reminders that are due. */
export const GET = route({ cron: true }, {}, () => sendDueReminders());
