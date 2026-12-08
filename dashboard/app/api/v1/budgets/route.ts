import { z } from "zod";
import { parseMonth, schemas } from "@life/domain";
import { route, badRequest } from "@/lib/api";
import { budgetsForMonth, moneyContext, setBudget } from "@/lib/money";

/** GET /budgets?month=2026-12: budgets in force that month (set once, they carry forward). */
export const GET = route({ user: true, scopes: ["read"] }, { query: z.object({ month: z.string().optional() }) }, async ({ query }) => {
  const month = query.month ? parseMonth(query.month) : (await moneyContext()).month;
  if (!month) throw badRequest("month must look like 2026-12");
  return { items: await budgetsForMonth(month), nextCursor: null };
});

/** Set a category budget (or the month total with categoryId null) from that month onward. 0 removes it. */
export const POST = route({ user: true }, { body: schemas.budgetInput }, ({ body }) => setBudget(body));
