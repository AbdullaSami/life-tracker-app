import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createAgentTasks } from "@/lib/agent";

/**
 * For an agent that plans your day. Send { tasks: [{ title, startAt?, dueAt?, priority?, notes?, ctaPhone?, ctaLabel?, projectId?, milestoneId? }] }.
 * Tasks you already have (same title, same deadline, still open) are skipped, so a retry is safe.
 */
export const POST = route({ user: true, scopes: ["tasks:write"] }, { body: schemas.agentTasksInput }, ({ body }) => createAgentTasks(body));
