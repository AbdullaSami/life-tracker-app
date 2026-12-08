import "server-only";
import { asc, eq } from "drizzle-orm";
import { schemas as S, projectGoal, todayIn, type SavingsGoal, type SavingsGoalInput, type SavingsGoalPatch } from "@life/domain";
import { getDb, schema } from "@/db";
import { notFound } from "@/lib/api";
import { getSettings } from "@/lib/settings";

const g = schema.savingsGoals;
type Row = typeof g.$inferSelect;

function toApi(r: Row, today: string): SavingsGoal {
  const p = projectGoal(r, today);
  return {
    id: r.id,
    name: r.name,
    targetMinor: r.targetMinor,
    savedMinor: r.savedMinor,
    monthlyMinor: r.monthlyMinor,
    currency: r.currency as SavingsGoal["currency"],
    targetDate: r.targetDate,
    progressPercent: p.progressPercent,
    expectedFinishOn: p.expectedFinishOn,
    neededMonthlyMinor: p.neededMonthlyMinor,
    archived: r.archived,
  };
}

async function today() {
  return todayIn((await getSettings()).timezone);
}

export async function listSavingsGoals({ includeArchived = false } = {}): Promise<SavingsGoal[]> {
  const db = await getDb();
  const [rows, d] = await Promise.all([db.select().from(g).orderBy(asc(g.createdAt)), today()]);
  return rows.filter((r) => includeArchived || !r.archived).map((r) => toApi(r, d));
}

export async function createSavingsGoal(input: SavingsGoalInput): Promise<SavingsGoal> {
  const data = S.savingsGoalInput.parse(input);
  const db = await getDb();
  const [row] = await db.insert(g).values({ ...data, targetDate: data.targetDate ?? null }).returning();
  return toApi(row!, await today());
}

export async function updateSavingsGoal(id: string, patch: SavingsGoalPatch): Promise<SavingsGoal> {
  const data = S.savingsGoalPatch.parse(patch);
  const db = await getDb();
  const [row] = Object.keys(data).length
    ? await db.update(g).set(data).where(eq(g.id, id)).returning()
    : await db.select().from(g).where(eq(g.id, id));
  if (!row) throw notFound("Savings goal");
  return toApi(row, await today());
}

export async function deleteSavingsGoal(id: string): Promise<void> {
  const db = await getDb();
  const deleted = await db.delete(g).where(eq(g.id, id)).returning({ id: g.id });
  if (!deleted.length) throw notFound("Savings goal");
}
