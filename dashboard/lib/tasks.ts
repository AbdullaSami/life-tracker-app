import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { schemas, type Task, type TaskPatch } from "@life/domain";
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
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    notes: row.notes,
    status: row.status,
    priority: row.priority,
    dueAt: row.dueAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}
