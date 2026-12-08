import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteAccount, getAccount, updateAccount } from "@/lib/money";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getAccount(params.id));
export const PATCH = route<typeof schemas.accountPatch, never, P>({ user: true }, { body: schemas.accountPatch }, ({ params, body }) => updateAccount(params.id, body));
/** Deletes an unused account; one with transactions is archived instead ({ archived: true }). */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteAccount(params.id));
