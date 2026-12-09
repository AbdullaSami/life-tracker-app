import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteProject, updateProject } from "@/lib/tasks";

type P = { id: string };

export const PATCH = route<typeof schemas.projectPatch, never, P>({ user: true }, { body: schemas.projectPatch }, ({ params, body }) => updateProject(params.id, body));
/** Its tasks stay, without a project. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteProject(params.id));
