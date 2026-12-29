import { route } from "@/lib/api";
import { unlinkOwedPayback } from "@/lib/money";

type P = { expenseId: string; transactionId: string };

/** That money did not pay back this expense: it stays recorded, no longer pointing at it. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => unlinkOwedPayback(params.expenseId, params.transactionId, "app"));
