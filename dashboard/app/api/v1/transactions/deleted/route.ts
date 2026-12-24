import { route } from "@/lib/api";
import { listDeletedTransactions } from "@/lib/money";

/** Transactions deleted in the last 30 days and not restored: undo their delete to restore them. */
export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listDeletedTransactions(), nextCursor: null }));
