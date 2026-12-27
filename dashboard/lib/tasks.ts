import "server-only";
import { and, asc, desc, eq, gte, isNotNull, ne, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { schemas, type Project, type ProjectInput, type ProjectPatch, type Task, type TaskInput, type TaskPatch, type TaskQuery } from "@life/domain";
import { notFound } from "@/lib/api";
import { nextSortOrder } from "@/lib/collections";

/** Tick a task done (or back to to-do). */
export async function setTaskDone(id: string, done: boolean): Promise<void> {
  const db = await getDb();
  const updated = await db
    .update(schema.tasks)
    .set({ status: done ? "done" : "todo", completedAt: done ? new Date() : null })
    .where(eq(schema.tasks.id, id))
    .returning({ id: schema.tasks.id });
  if (!updated.length) throw notFound("Task");
}

export const toApiTask = (row: typeof schema.tasks.$inferSelect): Task => ({
  id: row.id,
  projectId: row.projectId,
  milestoneId: row.milestoneId,
  title: row.title,
  notes: row.notes,
  status: row.status,
  priority: row.priority,
  startAt: row.startAt?.toISOString() ?? null,
  dueAt: row.dueAt?.toISOString() ?? null,
  completedAt: row.completedAt?.toISOString() ?? null,
  ctaPhone: row.ctaPhone,
  ctaLabel: row.ctaLabel,
  source: row.source,
  sortOrder: row.sortOrder,
});

type Finance = { spentMinor: number; collectedMinor: number; plannedMinor: number; milestoneCount: number; milestonesDone: number };
const noFinance: Finance = { spentMinor: 0, collectedMinor: 0, plannedMinor: 0, milestoneCount: 0, milestonesDone: 0 };

/**
 * What an API key may see of a project. The client link is a secret of the owner, so no key gets it.
 * A key without the `read` scope (a task-planning key) gets no money figures either.
 */
export function projectForKey(p: Project, scopes: readonly string[]): Project {
  const hidden: Project = { ...p, shareToken: null };
  if (scopes.includes("read") || scopes.includes("projects:write")) return hidden;
  return { ...hidden, budgetMinor: null, incomeMinor: null, spentMinor: 0, collectedMinor: 0, plannedMinor: 0 };
}

export const toApiProject = (row: typeof schema.projects.$inferSelect, openTaskCount = 0, f: Finance = noFinance): Project => ({
  id: row.id,
  name: row.name,
  area: row.area,
  status: row.status,
  dueOn: row.dueOn,
  openTaskCount,
  budgetMinor: row.budgetMinor,
  incomeMinor: row.incomeMinor,
  currency: row.currency as Project["currency"],
  shareToken: row.shareToken,
  ...f,
});

/** Money and milestone counts per project: expenses tagged to it, payments collected and planned, milestones done. */
async function financeByProject(): Promise<Map<string, Finance>> {
  const db = await getDb();
  const t = schema.transactions;
  const [spent, pays, miles] = await Promise.all([
    db
      .select({
        projectId: t.projectId,
        v: sql<string>`coalesce(sum(case when ${t.currency} = ${schema.projects.currency} then ${t.amountMinor} else ${t.baseAmountMinor} end), 0)::bigint`,
      })
      .from(t)
      .innerJoin(schema.projects, eq(schema.projects.id, t.projectId))
      .where(and(isNotNull(t.projectId), eq(t.direction, "out")))
      .groupBy(t.projectId),
    db
      .select({
        projectId: schema.collections.projectId,
        planned: sql<string>`coalesce(sum(${schema.collections.amountMinor}), 0)::bigint`,
        collected: sql<string>`coalesce(sum(case when ${schema.collections.transactionId} is not null then ${schema.collections.amountMinor} else 0 end), 0)::bigint`,
      })
      .from(schema.collections)
      .groupBy(schema.collections.projectId),
    db
      .select({ projectId: schema.milestones.projectId, n: sql<number>`count(*)::int`, done: sql<number>`count(*) filter (where ${schema.milestones.done})::int` })
      .from(schema.milestones)
      .groupBy(schema.milestones.projectId),
  ]);
  const out = new Map<string, Finance>();
  const at = (id: string) => out.get(id) ?? { ...noFinance };
  for (const r of spent) if (r.projectId) out.set(r.projectId, { ...at(r.projectId), spentMinor: Number(r.v) });
  for (const r of pays) out.set(r.projectId, { ...at(r.projectId), plannedMinor: Number(r.planned), collectedMinor: Number(r.collected) });
  for (const r of miles) out.set(r.projectId, { ...at(r.projectId), milestoneCount: r.n, milestonesDone: r.done });
  return out;
}

export async function createProject(input: ProjectInput): Promise<Project> {
  const data = schemas.projectInput.parse(input);
  const db = await getDb();
  const [row] = await db
    .insert(schema.projects)
    .values({ ...data, dueOn: data.dueOn ?? null, budgetMinor: data.budgetMinor ?? null, incomeMinor: data.incomeMinor ?? null, currency: data.currency ?? "EGP" })
    .returning();
  return toApiProject(row!);
}

export async function createTask(input: TaskInput, source: "manual" | "agent" = "manual"): Promise<Task> {
  const data = schemas.taskInput.parse(input);
  const db = await getDb();
  const [row] = await db
    .insert(schema.tasks)
    .values({
      ...data,
      notes: data.notes ?? null,
      projectId: data.projectId ?? null,
      milestoneId: data.milestoneId ?? null,
      startAt: data.startAt ? new Date(data.startAt) : null,
      dueAt: data.dueAt ? new Date(data.dueAt) : null,
      ctaPhone: data.ctaPhone?.trim() || null,
      ctaLabel: data.ctaLabel?.trim() || null,
      source,
      completedAt: data.status === "done" ? new Date() : null,
      // A project task goes to the bottom of the project's order
      sortOrder: data.projectId ? await nextSortOrder(schema.tasks, data.projectId) : 0,
    })
    .returning();
  return toApiTask(row!);
}

/** Update a task. Setting status to done stamps completedAt; moving it back clears it. */
export async function updateTask(id: string, patch: TaskPatch): Promise<Task> {
  const data = schemas.taskPatch.parse(patch);
  const db = await getDb();
  const values: Partial<typeof schema.tasks.$inferInsert> = {
    ...data,
    startAt: data.startAt === undefined ? undefined : data.startAt ? new Date(data.startAt) : null,
    dueAt: data.dueAt === undefined ? undefined : data.dueAt ? new Date(data.dueAt) : null,
    ctaPhone: data.ctaPhone === undefined ? undefined : data.ctaPhone?.trim() || null,
    ctaLabel: data.ctaLabel === undefined ? undefined : data.ctaLabel?.trim() || null,
  };
  if (data.status) values.completedAt = data.status === "done" ? new Date() : null;
  if (data.projectId) {
    // Moved to another project: it goes to the bottom of that project's order
    const [current] = await db.select({ projectId: schema.tasks.projectId }).from(schema.tasks).where(eq(schema.tasks.id, id));
    if (current && current.projectId !== data.projectId) values.sortOrder = await nextSortOrder(schema.tasks, data.projectId);
  }
  const [row] = await db.update(schema.tasks).set(values).where(eq(schema.tasks.id, id)).returning();
  if (!row) throw notFound("Task");
  return toApiTask(row);
}

export async function getProject(id: string): Promise<Project | null> {
  return (await listProjects()).find((p) => p.id === id) ?? null;
}

// ---------- Projects ----------

/** Projects with their open task counts: active first, then on hold, done and archived; by due date, then name. */
export async function listProjects(): Promise<Project[]> {
  const db = await getDb();
  const [rows, counts, finance] = await Promise.all([
    db
      .select()
      .from(schema.projects)
      .orderBy(
        sql`case ${schema.projects.status} when 'active' then 0 when 'on_hold' then 1 when 'done' then 2 else 3 end`,
        sql`${schema.projects.dueOn} asc nulls last`,
        asc(schema.projects.name),
      ),
    db
      .select({ projectId: schema.tasks.projectId, n: sql<number>`count(*)::int` })
      .from(schema.tasks)
      .where(ne(schema.tasks.status, "done"))
      .groupBy(schema.tasks.projectId),
    financeByProject(),
  ]);
  const open = new Map(counts.map((c) => [c.projectId, c.n]));
  return rows.map((p) => toApiProject(p, open.get(p.id) ?? 0, finance.get(p.id)));
}

export async function updateProject(id: string, patch: ProjectPatch): Promise<Project> {
  const data = schemas.projectPatch.parse(patch);
  const db = await getDb();
  const [row] = await db.update(schema.projects).set(data).where(eq(schema.projects.id, id)).returning();
  if (!row) throw notFound("Project");
  return (await listProjects()).find((p) => p.id === id) ?? toApiProject(row);
}

/** Deletes the project; its tasks stay, without a project. */
export async function deleteProject(id: string): Promise<void> {
  const db = await getDb();
  const gone = await db.delete(schema.projects).where(eq(schema.projects.id, id)).returning({ id: schema.projects.id });
  if (!gone.length) throw notFound("Project");
}

// ---------- Tasks ----------

/** Open tasks plus tasks done in the last `doneDays` days (0: open tasks only): by due date, or for one project in your order. */
export async function listTasks(query: TaskQuery = {}): Promise<Task[]> {
  const q = schemas.taskQuery.parse(query);
  const db = await getDb();
  const t = schema.tasks;
  const since = new Date(Date.now() - q.doneDays * 86_400_000);
  const rows = await db
    .select()
    .from(t)
    .where(and(q.project ? eq(t.projectId, q.project) : undefined, q.doneDays ? or(ne(t.status, "done"), gte(t.completedAt, since)) : ne(t.status, "done")))
    .orderBy(...(q.project ? [asc(t.sortOrder), desc(t.createdAt)] : [sql`${t.dueAt} asc nulls last`, desc(t.createdAt)]))
    .limit(500);
  return rows.map(toApiTask);
}

export async function getTask(id: string): Promise<Task> {
  const db = await getDb();
  const [row] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, id));
  if (!row) throw notFound("Task");
  return toApiTask(row);
}

export async function deleteTask(id: string): Promise<void> {
  const db = await getDb();
  const gone = await db.delete(schema.tasks).where(eq(schema.tasks.id, id)).returning({ id: schema.tasks.id });
  if (!gone.length) throw notFound("Task");
}
