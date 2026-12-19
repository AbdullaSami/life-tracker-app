import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createProject, listProjects } from "@/lib/tasks";

export const GET = route({ user: true, scopes: ["read", "tasks:write"] }, {}, async () => ({ items: await listProjects(), nextCursor: null }));
export const POST = route({ user: true }, { body: schemas.projectInput }, ({ body }) => createProject(body));
