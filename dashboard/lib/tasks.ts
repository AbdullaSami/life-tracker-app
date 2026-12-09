import "server-only";
import { and, asc, desc, eq, gte, ne, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { schemas, type Project, type ProjectInput, type ProjectPatch, type Task, type TaskInput, type TaskPatch, type TaskQuery } from "@life/domain";
import { notFound } from "@/lib/api";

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
  title: row.title,
  notes: row.notes,
  status: row.status,
  priority: row.priority,
  dueAt: row.dueAt?.toISOString() ?? null,
  completedAt: row.completedAt?.toISOString() ?? null,
});

export const toApiProject = (row: typeof schema.projects.$inferSelect, openTaskCount = 0): Project => ({
  id: row.id,
  name: row.name,
  area: row.area,
  status: row.status,
  dueOn: row.dueOn,
  openTaskCount,
});

export async function createProject(input: ProjectInput): Promise<Project> {
  const data = schemas.projectInput.parse(input);
  const db = await getDb();
  const [row] = await db.insert(schema.projects).values({ ...data, dueOn: data.dueOn ?? null }).returning();
  return toApiProject(row!);
}

export async function createTask(input: TaskInput): Promise<Task> {
  const data = schemas.taskInput.parse(input);
  const db = await getDb();
  const [row] = await db
    .insert(schema.tasks)
    .values({ ...data, notes: data.notes ?? null, projectId: data.projectId ?? null, dueAt: data.dueAt ? new Date(data.dueAt) : null, completedAt: data.status === "done" ? new Date() : null })
    .returning();
  return toApiTask(row!);
}

/** Update a task. Setting status to done stamps completedAt; moving it back clears it. */
export async function updateTask(id: string, patch: TaskPatch): Promise<Task> {
  const data = schemas.taskPatch.parse(patch);
  const db = await getDb();
  const values: Partial<typeof schema.tasks.$inferInsert> = {
    ...data,
    dueAt: data.dueAt === undefined ? undefined : data.dueAt ? new Date(data.dueAt) : null,
  };
  if (data.status) values.completedAt = data.status === "done" ? new Date() : null;
  const [row] = await db.update(schema.tasks).set(values).where(eq(schema.tasks.id, id)).returning();
  if (!row) throw notFound("Task");
  return toApiTask(row);
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await getDb();
  const [row] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
  return row ? toApiProject(row) : null;
}

// ---------- Projects ----------

/** Projects with their open task counts: active first, then on hold, done and archived; by due date, then name. */
export async function listProjects(): Promise<Project[]> {
  const db = await getDb();
  const [rows, counts] = await Promise.all([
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
  ]);
  const open = new Map(counts.map((c) => [c.projectId, c.n]));
  return rows.map((p) => toApiProject(p, open.get(p.id) ?? 0));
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

/** Open tasks plus tasks done in the last `doneDays` days (0: open tasks only), optionally for one project. */
export async function listTasks(query: TaskQuery = {}): Promise<Task[]> {
  const q = schemas.taskQuery.parse(query);
  const db = await getDb();
  const t = schema.tasks;
  const since = new Date(Date.now() - q.doneDays * 86_400_000);
  const rows = await db
    .select()
    .from(t)
    .where(and(q.project ? eq(t.projectId, q.project) : undefined, q.doneDays ? or(ne(t.status, "done"), gte(t.completedAt, since)) : ne(t.status, "done")))
    .orderBy(sql`${t.dueAt} asc nulls last`, desc(t.createdAt))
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
