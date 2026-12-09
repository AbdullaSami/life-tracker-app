import { route } from "@/lib/api";
import { automaticReminders } from "@/lib/reminders";

/** Bill and trial alerts made from Subscriptions and bills, next 60 days. */
export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await automaticReminders(), nextCursor: null }));
