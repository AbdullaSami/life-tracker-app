import "server-only";
import { z } from "zod";
import { and, eq, isNull, ne } from "drizzle-orm";
import { schemas, todayIn, type AgentPlanInput, type AgentProjectInput, type AgentTasksInput, type Project, type Task } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { createCollection, createMilestone, listCollections, listMilestones } from "@/lib/collections";
import { listAccounts } from "@/lib/money";
import { createProject, createTask, listProjects, listTasks, projectForKey } from "@/lib/tasks";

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
    // Where a payment can land. No balances: a key that plans projects does not need to see them.
    ...(!keyScopes || keyScopes.includes("projects:write") || keyScopes.includes("read")
      ? { accounts: (await listAccounts()).map((a) => ({ id: a.id, name: a.name, currency: a.currency, kind: a.kind })) }
      : {}),
  };
}

type PlanResult = {
  milestones: { id: string; title: string; created: boolean }[];
  payments: { id: string; title: string; amountMinor: number; milestone: string | null; created: boolean }[];
};

/**
 * Add milestones and payments to a project. Safe to retry: a milestone with the same title is reused, and a payment
 * with the same title, amount and milestone is skipped.
 */
export async function addAgentPlan(projectId: string, plan: AgentPlanInput): Promise<PlanResult> {
  return applyPlan(projectId, schemas.agentPlanInput.parse(plan));
}

/** The plan after parsing: amounts are already in minor units, so parse only once. */
async function applyPlan(projectId: string, data: z.output<typeof schemas.agentPlanInput>): Promise<PlanResult> {
  const accountIds = new Set((await listAccounts()).map((a) => a.id));
  const wanted = [...(data.payments ?? []), ...(data.milestones ?? []).flatMap((m) => m.payments ?? [])];
  for (const p of wanted) if (p.accountId && !accountIds.has(p.accountId)) throw badRequest(`Unknown accountId for “${p.title}”. Take it from GET /api/v1/agent/context.`);

  const existingMilestones = await listMilestones(projectId);
  const existingPayments = await listCollections({ projectId });
  const out: PlanResult = { milestones: [], payments: [] };

  const pay = async (p: (typeof wanted)[number], milestoneId: string | null) => {
    const same = existingPayments.find((c) => c.milestoneId === milestoneId && c.amountMinor === p.amount && c.title.toLowerCase() === p.title.toLowerCase());
    if (same) return out.payments.push({ id: same.id, title: same.title, amountMinor: same.amountMinor, milestone: milestoneId, created: false });
    const made = await createCollection(projectId, { title: p.title, amountMinor: p.amount, dueOn: p.dueOn ?? null, accountId: p.accountId ?? null, milestoneId });
    existingPayments.push(made);
    out.payments.push({ id: made.id, title: made.title, amountMinor: made.amountMinor, milestone: milestoneId, created: true });
  };

  for (const ms of data.milestones ?? []) {
    const found = existingMilestones.find((e) => e.title.toLowerCase() === ms.title.toLowerCase());
    const row = found ?? (await createMilestone(projectId, { title: ms.title, notes: ms.notes ?? null, dueOn: ms.dueOn ?? null }));
    if (!found) existingMilestones.push(row);
    out.milestones.push({ id: row.id, title: row.title, created: !found });
    for (const p of ms.payments ?? []) await pay(p, row.id);
  }
  for (const p of data.payments ?? []) await pay(p, null);
  return out;
}

/** Create a project with its milestones and payments. An active project with the same name is reused, so a retry adds nothing twice. */
export async function createAgentProject(input: AgentProjectInput): Promise<{ project: Project; created: boolean } & PlanResult> {
  const data = schemas.agentProjectInput.parse(input);
  const same = (await listProjects()).find((p) => p.status !== "archived" && p.name.toLowerCase() === data.name.toLowerCase());
  const project =
    same ??
    (await createProject({ name: data.name, area: data.area, dueOn: data.dueOn ?? null, currency: data.currency, budgetMinor: data.budget ?? null, incomeMinor: data.income ?? null }));
  const plan = await applyPlan(project.id, { milestones: data.milestones, payments: data.payments });
  return { project: { ...project, shareToken: null }, created: !same, ...plan };
}
