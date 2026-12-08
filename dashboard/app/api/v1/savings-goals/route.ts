import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createSavingsGoal, listSavingsGoals } from "@/lib/money";

export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listSavingsGoals(), nextCursor: null }));
export const POST = route({ user: true }, { body: schemas.savingsGoalInput }, ({ body }) => createSavingsGoal(body));
