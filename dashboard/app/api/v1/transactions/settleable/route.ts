import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { listSettleableExpenses } from "@/lib/money";

/** Expenses an income can settle (not fully paid back yet), newest first, plus ?include=<id>. */
export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.settleableQuery }, async ({ query }) => ({
  items: await listSettleableExpenses(query),
  nextCursor: null,
}));
