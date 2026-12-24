import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { recordReconcile } from "@/lib/money";

type P = { id: string };

/** Record a balance adjustment so the balance equals what you counted (no change when it already does). */
export const POST = route<typeof schemas.reconcileInput, never, P>({ user: true, scopes: ["transactions:write"] }, { body: schemas.reconcileInput }, ({ params, body, caller }) =>
  recordReconcile(params.id, body, caller.kind === "apiKey" ? "shortcut" : "app"),
);
