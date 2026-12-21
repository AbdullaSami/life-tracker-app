import { z } from "zod";
import type { AgentProjectInput } from "@life/domain";
import { route } from "@/lib/api";
import { createAgentProject } from "@/lib/agent";

/**
 * For an agent that sets up a client project. Send { name, area, dueOn?, budget?, income?, milestones?: [{ title, dueOn?, payments?: [{ title, amount, dueOn?, accountId? }] }], payments? }.
 * Amounts are in pounds (15000 or 2500.50). The same name sent again adds to that project instead of copying it.
 * The body goes to createAgentProject as sent: it validates and turns pounds into piastres itself, so parsing it
 * here too would convert the amounts twice (15000 stored as 150,000,000 piastres).
 */
export const POST = route({ user: true, scopes: ["projects:write"] }, { body: z.unknown() }, ({ body }) => createAgentProject(body as AgentProjectInput));
