import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { recordOwedPayback } from "@/lib/money";

type P = { expenseId: string };

/** Money someone gave back for this expense: income into an account, pointed at it ({ settle } marks the rest settled). */
export const POST = route<typeof schemas.owedPaybackInput, never, P>({ user: true }, { body: schemas.owedPaybackInput }, ({ params, body }) =>
  recordOwedPayback(params.expenseId, body, "app"),
);
