import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteSavingsGoal, updateSavingsGoal } from "@/lib/money";

type P = { id: string };

export const PATCH = route<typeof schemas.savingsGoalPatch, never, P>({ user: true }, { body: schemas.savingsGoalPatch }, ({ params, body }) =>
  updateSavingsGoal(params.id, body),
);
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteSavingsGoal(params.id));
