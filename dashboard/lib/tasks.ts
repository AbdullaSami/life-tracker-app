import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { schemas, type Project, type ProjectInput, type Task, type TaskInput, type TaskPatch } from "@life/domain";
import { notFound } from "@/lib/api";

/** Tick a task done (or back to to-do). Projects, lists and the board come in phase 7. */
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
