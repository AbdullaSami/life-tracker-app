import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createAgentProject } from "@/lib/agent";

/**
 * For an agent that sets up a client project. Send { name, area, dueOn?, budget?, income?, milestones?: [{ title, dueOn?, payments?: [{ title, amount, dueOn?, accountId? }] }], payments? }.
 * Amounts are in pounds (15000 or 2500.50). The same name sent again adds to that project instead of copying it.
 */
export const POST = route({ user: true, scopes: ["projects:write"] }, { body: schemas.agentProjectInput }, ({ body }) => createAgentProject(body));
