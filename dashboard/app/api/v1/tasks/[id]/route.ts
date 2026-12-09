import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteTask, getTask, updateTask } from "@/lib/tasks";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getTask(params.id));
/** Status done stamps completedAt; moving it back clears it. */
export const PATCH = route<typeof schemas.taskPatch, never, P>({ user: true }, { body: schemas.taskPatch }, ({ params, body }) => updateTask(params.id, body));
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteTask(params.id));
