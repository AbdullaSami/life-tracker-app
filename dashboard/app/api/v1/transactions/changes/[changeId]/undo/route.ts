import { route } from "@/lib/api";
import { undoTransactionChange } from "@/lib/money";

type P = { changeId: string };

/** Undo one change in a transaction's history (an edit, an add, or a delete: restores it). */
export const POST = route<never, never, P>({ user: true }, {}, ({ params }) => undoTransactionChange(params.changeId, "app"));
