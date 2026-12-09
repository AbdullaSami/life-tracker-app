import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { updateJob } from "@/lib/work";

/** Name, colour, weekly schedule; active false stops it (its days stay). */
export const PATCH = route<typeof schemas.jobPatch, never, { id: string }>({ user: true }, { body: schemas.jobPatch }, ({ params, body }) => updateJob(params.id, body));
