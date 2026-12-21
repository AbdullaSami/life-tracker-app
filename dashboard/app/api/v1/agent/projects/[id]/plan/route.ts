import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { addAgentPlan } from "@/lib/agent";
import { assertProject } from "@/lib/collections";

type P = { id: string };

/** Add milestones and payments to a project you already have. Retries are safe: same title (and amount) is not added twice. */
export const POST = route<typeof schemas.agentPlanInput, never, P>({ user: true, scopes: ["projects:write"] }, { body: schemas.agentPlanInput }, async ({ params, body }) => {
  await assertProject(params.id);
  return addAgentPlan(params.id, body);
});
