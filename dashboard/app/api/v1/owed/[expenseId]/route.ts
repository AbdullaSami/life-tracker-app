import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { closeOwed, getOwed, removeOwed, setOwed } from "@/lib/money";

type P = { expenseId: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getOwed(params.expenseId));
/** Who owes you for this expense, and how much of it. */
export const PUT = route<typeof schemas.owedInput, never, P>({ user: true }, { body: schemas.owedInput }, ({ params, body }) => setOwed(params.expenseId, body));
/** Settled outside the app or forgiven ({ closed }), or open again ({ closed: null }). */
export const PATCH = route<typeof schemas.owedClose, never, P>({ user: true }, { body: schemas.owedClose }, ({ params, body }) => closeOwed(params.expenseId, body));
/** Nobody owes you for it after all. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => removeOwed(params.expenseId));
