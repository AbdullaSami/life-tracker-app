import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { markPaid } from "@/lib/subscriptions";

/** Mark the current due date as paid; the item moves to its next due date. */
export const POST = route<typeof schemas.markPaidInput, never, { id: string }>({ user: true }, { body: schemas.markPaidInput }, ({ params, body }) =>
  markPaid(params.id, body),
);
