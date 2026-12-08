import { z } from "zod";
import { parseMonth } from "@life/domain";
import { badRequest, route } from "@/lib/api";
import { moneySummary } from "@/lib/money";

/** Monthly report: income, spent, saved, fixed bills, by category with budgets, top merchants, budget alerts. */
export const GET = route({ user: true, scopes: ["read"] }, { query: z.object({ month: z.string().optional() }) }, async ({ query }) => {
  const month = query.month ? parseMonth(query.month) : undefined;
  if (query.month && !month) throw badRequest("month must look like 2026-12");
  return moneySummary(month ?? undefined);
});
