import { route } from "@/lib/api";
import { undoPayment } from "@/lib/subscriptions";

/** Undo the latest payment: the item goes back to the due date it covered. Returns the item. */
export const DELETE = route<never, never, { id: string; paymentId: string }>({ user: true }, {}, ({ params }) => undoPayment(params.id, params.paymentId));
