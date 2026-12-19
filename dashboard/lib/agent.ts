import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import { todayIn, type AgentTasksInput, type Task } from "@life/domain";
import { getDb, schema } from "@/db";
import { getSettings } from "@/lib/settings";
import { listCollections, listMilestones } from "@/lib/collections";
import { createTask, listProjects, listTasks, projectForKey } from "@/lib/tasks";

/** Create the tasks an agent planned. Same title and deadline as an open task: skipped, so retries do not double up. */
export async function createAgentTasks(input: AgentTasksInput): Promise<{ created: Task[]; skipped: { title: string; reason: string }[] }> {
  const db = await getDb();
  const t = schema.tasks;
  const created: Task[] = [];
  const skipped: { title: string; reason: string }[] = [];
  for (const item of input.tasks) {
    const dueAt = item.dueAt ? new Date(item.dueAt) : null;
    const same = await db
      .select({ id: t.id, dueAt: t.dueAt })
      .from(t)
      .where(and(eq(t.title, item.title.trim()), ne(t.status, "done"), dueAt ? eq(t.dueAt, dueAt) : isNull(t.dueAt)))
      .limit(1);
    if (same.length) {
      skipped.push({ title: item.title, reason: "An open task with this title and deadline already exists" });
      continue;
    }
    created.push(await createTask(item, "agent"));
  }
  return { created, skipped };
}

/** Everything an agent needs to plan your days: dates, open tasks, projects with their milestones and payments. */
export async function agentContext(keyScopes?: readonly string[]) {
  const { timezone } = await getSettings();
  const [tasks, projects, openPayments] = await Promise.all([listTasks({ doneDays: 0 }), listProjects(), listCollections({ openOnly: true })]);
  const active = projects.filter((p) => p.status === "active" || p.status === "on_hold");
  return {
    today: todayIn(timezone),
    timezone,
    dailyTasks: tasks.filter((t) => !t.projectId),
    projectTasks: tasks.filter((t) => t.projectId),
    projects: await Promise.all(active.map(async (p) => ({ ...(keyScopes ? projectForKey(p, keyScopes) : p), milestones: await listMilestones(p.id), openPayments: openPayments.filter((c) => c.projectId === p.id) }))),
  };
}
