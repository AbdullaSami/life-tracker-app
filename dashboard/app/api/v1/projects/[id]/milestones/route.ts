import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createMilestone, listMilestones } from "@/lib/collections";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, async ({ params }) => ({ items: await listMilestones(params.id), nextCursor: null }));
export const POST = route<typeof schemas.milestoneInput, never, P>({ user: true }, { body: schemas.milestoneInput }, ({ params, body }) => createMilestone(params.id, body));
