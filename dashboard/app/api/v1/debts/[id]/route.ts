import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { getDebt, removeDebt, updateDebt } from "@/lib/money";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getDebt(params.id));
/** Rename the lender, change the note, settle or forgive by hand ({ closed }), or open it again ({ closed: null }). */
export const PATCH = route<typeof schemas.debtPatch, never, P>({ user: true }, { body: schemas.debtPatch }, ({ params, body }) => updateDebt(params.id, body));
/** Recorded by mistake: removes the loan and the money it recorded. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => removeDebt(params.id, "app"));
