import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createProject, listProjects, projectForKey } from "@/lib/tasks";

export const GET = route({ user: true, scopes: ["read", "tasks:write", "projects:write"] }, {}, async ({ caller }) => {
  const items = await listProjects();
  return { items: caller.kind === "apiKey" ? items.map((p) => projectForKey(p, caller.scopes)) : items, nextCursor: null };
});
export const POST = route({ user: true }, { body: schemas.projectInput }, ({ body }) => createProject(body));
