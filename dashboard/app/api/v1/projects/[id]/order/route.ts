import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { reorderProject } from "@/lib/project-order";

type P = { id: string };

/** Your drag and drop order of the project's tasks, milestones or payments. */
export const POST = route<typeof schemas.projectOrderInput, never, P>({ user: true }, { body: schemas.projectOrderInput }, ({ params, body }) => reorderProject(params.id, body));
