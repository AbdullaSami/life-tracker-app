import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createReminder, listReminders } from "@/lib/reminders";

/** Reminders to come, soonest first; ?done=true for sent and finished ones. */
export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.reminderQuery }, async ({ query }) => ({ items: await listReminders(query), nextCursor: null }));
export const POST = route({ user: true }, { body: schemas.reminderInput }, ({ body }) => createReminder(body));
