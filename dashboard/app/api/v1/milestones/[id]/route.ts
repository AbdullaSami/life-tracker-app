import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteMilestone, updateMilestone } from "@/lib/collections";

type P = { id: string };

export const PATCH = route<typeof schemas.milestonePatch, never, P>({ user: true }, { body: schemas.milestonePatch }, ({ params, body }) => updateMilestone(params.id, body));
/** Its tasks and payments stay, without the milestone. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteMilestone(params.id));
