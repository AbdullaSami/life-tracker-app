import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteBank, getBank, updateBank } from "@/lib/banks";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getBank(params.id));
export const PATCH = route<typeof schemas.bankPatch, never, P>({ user: true }, { body: schemas.bankPatch }, ({ params, body }) => updateBank(params.id, body));
/** Only a bank without accounts can be deleted. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteBank(params.id));
