import "server-only";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { todayIn, type Collection, type Milestone, type Project, type Task } from "@life/domain";
import { getDb, schema } from "@/db";
import { notFound } from "@/lib/api";
import { listCollections, listMilestones } from "@/lib/collections";
import { getSettings } from "@/lib/settings";
import { getProject, listTasks } from "@/lib/tasks";

const newToken = () => randomBytes(18).toString("base64url");

/** Turn the client link on, or replace it with a new one (the old link stops working). */
export async function shareProject(id: string): Promise<Project> {
  const db = await getDb();
  const [row] = await db.update(schema.projects).set({ shareToken: newToken() }).where(eq(schema.projects.id, id)).returning({ id: schema.projects.id });
  if (!row) throw notFound("Project");
  return (await getProject(id))!;
}

/** Turn the client link off. */
export async function unshareProject(id: string): Promise<Project> {
  const db = await getDb();
  const [row] = await db.update(schema.projects).set({ shareToken: null }).where(eq(schema.projects.id, id)).returning({ id: schema.projects.id });
  if (!row) throw notFound("Project");
  return (await getProject(id))!;
}

export type SharedView = {
  today: string;
  owner: string | null;
  paymentDetails: string | null;
  paymentLink: string | null;
  project: { id: string; name: string; dueOn: string | null; currency: Project["currency"] };
  milestones: { id: string; title: string; dueOn: string | null; done: boolean; doneOn: string | null }[];
  payments: { id: string; title: string; milestone: string | null; amountMinor: number; currency: Collection["currency"]; dueOn: string | null; paid: boolean; paidOn: string | null }[];
  board: { todo: SharedTask[]; doing: SharedTask[]; done: SharedTask[] };
};
type SharedTask = { id: string; title: string; milestone: string | null; dueAt: string | null };

/**
 * What the client may see: tasks by column (done ones from this week), milestones and payments.
 * No notes, phone numbers, budget, income, expenses or account names.
 */
export async function sharedView(token: string): Promise<SharedView | null> {
  if (!token || token.length < 10) return null;
  const db = await getDb();
  const [row] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.shareToken, token));
  if (!row) return null;
  const [project, milestones, collections, tasks, settings] = await Promise.all([
    getProject(row.id),
    listMilestones(row.id),
    listCollections({ projectId: row.id }),
    listTasks({ project: row.id, doneDays: 7 }),
    getSettings(),
  ]);
  if (!project) return null;
  const mTitle = new Map(milestones.map((m: Milestone) => [m.id, m.title]));
  const pick = (status: Task["status"]): SharedTask[] =>
    tasks.filter((t) => t.status === status).map((t) => ({ id: t.id, title: t.title, milestone: t.milestoneId ? (mTitle.get(t.milestoneId) ?? null) : null, dueAt: t.dueAt }));
  return {
    today: todayIn(settings.timezone),
    owner: settings.invoiceName,
    paymentDetails: settings.invoiceDetails,
    paymentLink: settings.invoicePaymentLink,
    project: { id: project.id, name: project.name, dueOn: project.dueOn, currency: project.currency },
    milestones: milestones.map((m) => ({ id: m.id, title: m.title, dueOn: m.dueOn, done: m.done, doneOn: m.completedAt?.slice(0, 10) ?? null })),
    payments: collections.map((c) => ({
      id: c.id,
      title: c.title,
      milestone: c.milestoneId ? (mTitle.get(c.milestoneId) ?? null) : null,
      amountMinor: c.amountMinor,
      currency: c.currency,
      dueOn: c.dueOn,
      paid: !!c.collectedAt,
      paidOn: c.collectedAt?.slice(0, 10) ?? null,
    })),
    board: { todo: pick("todo"), doing: pick("doing"), done: pick("done") },
  };
}
