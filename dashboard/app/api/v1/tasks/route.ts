import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createTask, listTasks } from "@/lib/tasks";

/** Open tasks plus those done in the last ?doneDays (7) days; ?project= for one project. */
export const GET = route({ user: true, scopes: ["read", "tasks:write"] }, { query: schemas.taskQuery }, async ({ query }) => ({ items: await listTasks(query), nextCursor: null }));
export const POST = route({ user: true, scopes: ["tasks:write"] }, { body: schemas.taskInput }, ({ body, caller }) => createTask(body, caller.kind === "apiKey" ? "agent" : "manual"));
