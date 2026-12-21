import { z } from "zod";
import type { AgentPlanInput } from "@life/domain";
import { route } from "@/lib/api";
import { addAgentPlan } from "@/lib/agent";
import { assertProject } from "@/lib/collections";

type P = { id: string };

/**
 * Add milestones and payments to a project you already have. Retries are safe: same title (and amount) is not added twice.
 * The body goes to addAgentPlan as sent: it validates and turns pounds into piastres itself, so it is not parsed here.
 */
export const POST = route<z.ZodUnknown, never, P>({ user: true, scopes: ["projects:write"] }, { body: z.unknown() }, async ({ params, body }) => {
  await assertProject(params.id);
  return addAgentPlan(params.id, body as AgentPlanInput);
});
