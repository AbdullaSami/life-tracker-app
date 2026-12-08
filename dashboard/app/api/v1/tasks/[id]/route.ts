import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { updateTask } from "@/lib/tasks";

/** Update a task (the Home screen ticks tasks done). Listing and creating come in phase 7. */
export const PATCH = route<typeof schemas.taskPatch, never, { id: string }>({ user: true }, { body: schemas.taskPatch }, ({ params, body }) => updateTask(params.id, body));
