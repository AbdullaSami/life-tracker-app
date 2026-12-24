import { route } from "@/lib/api";
import { listTransactionHistory } from "@/lib/money";

type P = { id: string };

/** Every add, edit, delete and restore of this transaction, newest first (also for a deleted one). */
export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, async ({ params }) => ({ items: await listTransactionHistory(params.id), nextCursor: null }));
