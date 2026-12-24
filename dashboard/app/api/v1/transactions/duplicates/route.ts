import { route } from "@/lib/api";
import { listPossibleDuplicates } from "@/lib/money";

/** Pairs of saved transactions that look like the same money (last 60 days), minus the ones marked fine. */
export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listPossibleDuplicates(), nextCursor: null }));
