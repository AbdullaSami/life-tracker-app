import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { schemas as S, monthStart, type Budget, type BudgetInput, type IsoDate } from "@life/domain";
import { getDb, schema } from "@/db";
import { notFound } from "@/lib/api";
import { rowsOf } from "./accounts";

const b = schema.budgets;

/**
 * Budgets in force for a month: for each category (and the total, categoryId null) the latest
 * budget set on or before that month. Set a budget once and it carries forward; set 0 to stop it.
 */
export async function budgetsForMonth(month: IsoDate): Promise<Budget[]> {
  const db = await getDb();
  const rows = rowsOf<{ id: string; month: string; category_id: string | null; amount_minor: string | number }>(
    await db.execute(sql`
      select distinct on (${b.categoryId}) ${b.id} as id, ${b.month}::text as month, ${b.categoryId} as category_id, ${b.amountMinor} as amount_minor
        from ${b}
       where ${b.month} <= ${monthStart(month)}::date
       order by ${b.categoryId}, ${b.month} desc`),
  );
  return rows
    .map((r) => ({ id: r.id, month: r.month, categoryId: r.category_id, amountMinor: Number(r.amount_minor) }))
    .filter((r) => r.amountMinor > 0);
}

/** Set the budget for a category (or the month total) from `month` onward. */
export async function setBudget(input: BudgetInput): Promise<Budget> {
  const data = S.budgetInput.parse(input);
  const month = monthStart(data.month);
  const db = await getDb();
  const match = and(eq(b.month, month), data.categoryId ? eq(b.categoryId, data.categoryId) : isNull(b.categoryId));
  const [existing] = await db.select().from(b).where(match);
  const [row] = existing
    ? await db.update(b).set({ amountMinor: data.amountMinor }).where(eq(b.id, existing.id)).returning()
    : await db.insert(b).values({ month, categoryId: data.categoryId, amountMinor: data.amountMinor }).returning();
  return { id: row!.id, month: row!.month, categoryId: row!.categoryId, amountMinor: row!.amountMinor };
}

export async function deleteBudget(id: string): Promise<void> {
  const db = await getDb();
  const deleted = await db.delete(b).where(eq(b.id, id)).returning({ id: b.id });
  if (!deleted.length) throw notFound("Budget");
}
