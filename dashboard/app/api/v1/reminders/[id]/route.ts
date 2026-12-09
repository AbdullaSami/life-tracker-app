import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteReminder, getReminder, updateReminder } from "@/lib/reminders";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getReminder(params.id));
export const PATCH = route<typeof schemas.reminderPatch, never, P>({ user: true }, { body: schemas.reminderPatch }, ({ params, body }) => updateReminder(params.id, body));
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteReminder(params.id));
