import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Category, CategoryInput, CategoryPatch } from "@life/domain";
import { schemas as S } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";

type Row = typeof schema.categories.$inferSelect;

const toApi = (r: Row): Category => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  color: r.color,
  icon: r.icon,
  isFixed: r.isFixed,
  settlesExpenses: r.settlesExpenses,
  archived: r.archived,
});

export async function listCategories({ includeArchived = false } = {}): Promise<Category[]> {
  const db = await getDb();
  const rows = await db.select().from(schema.categories).orderBy(asc(schema.categories.kind), asc(schema.categories.sortOrder), asc(schema.categories.name));
  return rows.filter((r) => includeArchived || !r.archived).map(toApi);
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  const data = S.categoryInput.parse(input);
  const db = await getDb();
  const [{ next } = { next: 0 }] = await db.select({ next: sql<number>`coalesce(max(${schema.categories.sortOrder}), 0)::int + 1` }).from(schema.categories);
  const [row] = await db
    .insert(schema.categories)
    .values({ ...data, color: data.color ?? null, icon: data.icon ?? null, settlesExpenses: data.kind === "income" && data.settlesExpenses, sortOrder: next })
    .returning();
  return toApi(row!);
}

export async function updateCategory(id: string, patch: CategoryPatch): Promise<Category> {
  const data = S.categoryPatch.parse(patch);
  const db = await getDb();
  if (data.settlesExpenses) {
    const [c] = await db.select({ kind: schema.categories.kind }).from(schema.categories).where(eq(schema.categories.id, id));
    if (!c) throw notFound("Category");
    if (c.kind !== "income") throw badRequest("Only an income category can settle expenses");
  }
  const [row] = await db.update(schema.categories).set(data).where(eq(schema.categories.id, id)).returning();
  if (!row) throw notFound("Category");
  return toApi(row);
}

/** Delete an unused category; archive it when transactions use it (they keep their category). */
export async function deleteCategory(id: string): Promise<{ archived: boolean }> {
  const db = await getDb();
  const [used] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.transactions).where(eq(schema.transactions.categoryId, id));
  if ((used?.n ?? 0) > 0) {
    await db.update(schema.categories).set({ archived: true }).where(eq(schema.categories.id, id));
    return { archived: true };
  }
  const deleted = await db.delete(schema.categories).where(eq(schema.categories.id, id)).returning({ id: schema.categories.id });
  if (!deleted.length) throw notFound("Category");
  return { archived: false };
}

/** The "Bank fees" expense category, created the first time it is needed. */
export async function bankFeesCategoryId(): Promise<string> {
  const db = await getDb();
  const c = schema.categories;
  const [found] = await db.select({ id: c.id }).from(c).where(and(sql`lower(${c.name}) = 'bank fees'`, eq(c.kind, "expense")));
  if (found) return found.id;
  const [{ next } = { next: 0 }] = await db.select({ next: sql<number>`coalesce(max(${c.sortOrder}), 0)::int + 1` }).from(c);
  const [created] = await db.insert(c).values({ name: "Bank fees", kind: "expense", icon: "landmark", color: "#5E6B67", sortOrder: next }).returning({ id: c.id });
  return created!.id;
}
