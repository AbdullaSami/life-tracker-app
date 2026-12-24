import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { checkReconcile } from "@/lib/money";

type P = { id: string };

/** Cash check: the difference between the balance and what you counted, with likely causes. Reads only. */
export const POST = route<typeof schemas.reconcileCheckInput, never, P>({ user: true, scopes: ["read"] }, { body: schemas.reconcileCheckInput }, ({ params, body }) => checkReconcile(params.id, body));
