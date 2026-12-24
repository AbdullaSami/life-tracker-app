import { route } from "@/lib/api";
import { listOwed } from "@/lib/money";

/** Owed to me: expenses paid for someone else, still owed, closed, and ones money came back for but never marked. */
export const GET = route({ user: true, scopes: ["read"] }, {}, () => listOwed());
