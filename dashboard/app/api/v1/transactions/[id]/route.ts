import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteTransaction, getTransaction, updateTransaction } from "@/lib/money";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getTransaction(params.id));
export const PATCH = route<typeof schemas.transactionPatch, never, P>({ user: true }, { body: schemas.transactionPatch }, ({ params, body }) =>
  updateTransaction(params.id, body, "app"),
);
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteTransaction(params.id, "app"));
