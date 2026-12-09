import "server-only";
import { and, asc, desc, eq, lte } from "drizzle-orm";
import {
  addDays,
  DUE_SOON_DAYS,
  dueDatesUntil,
  formatMoney,
  formatWeekdayDay,
  hasPriceChange,
  nextReminderAt,
  schemas,
  todayIn,
  type AutoReminder,
  type Reminder,
  type ReminderInput,
  type ReminderLinkKind,
  type ReminderPatch,
  type ReminderQuery,
} from "@life/domain";
import { getDb, schema } from "@/db";
import { notFound } from "@/lib/api";
import { sendPush, type PushNote } from "@/lib/push";
import { getSettings } from "@/lib/settings";

const r = schema.reminders;
type Row = typeof r.$inferSelect;
type Names = { task: string | null; project: string | null; subscription: string | null; course: string | null; job: string | null };

function linkOf(row: Row, names: Names): Reminder["linkedTo"] {
  const links: [ReminderLinkKind, string | null, string | null][] = [
    ["task", row.taskId, names.task],
    ["project", row.projectId, names.project],
    ["subscription", row.subscriptionId, names.subscription],
    ["course", row.courseId, names.course],
    ["job", row.jobId, names.job],
  ];
  const hit = links.find(([, id]) => id);
  return hit ? { kind: hit[0], id: hit[1]!, label: hit[2] ?? "" } : null;
}

const toApi = (row: Row, names: Names): Reminder => ({
  id: row.id,
  title: row.title,
  notes: row.notes,
  dueAt: row.dueAt.toISOString(),
  repeat: row.repeat,
  repeatDays: row.repeatDays ?? null,
  taskId: row.taskId,
  projectId: row.projectId,
  subscriptionId: row.subscriptionId,
  courseId: row.courseId,
  jobId: row.jobId,
  linkedTo: linkOf(row, names),
  done: row.done,
  lastSentAt: row.lastSentAt?.toISOString() ?? null,
});

async function selectWithNames(where: ReturnType<typeof and>, order: "asc" | "desc" = "asc", limit = 500) {
  const db = await getDb();
  return db
    .select({
      r,
      task: schema.tasks.title,
      project: schema.projects.name,
      subscription: schema.subscriptions.name,
      course: schema.courses.title,
      job: schema.jobs.name,
    })
    .from(r)
    .leftJoin(schema.tasks, eq(schema.tasks.id, r.taskId))
    .leftJoin(schema.projects, eq(schema.projects.id, r.projectId))
    .leftJoin(schema.subscriptions, eq(schema.subscriptions.id, r.subscriptionId))
    .leftJoin(schema.courses, eq(schema.courses.id, r.courseId))
    .leftJoin(schema.jobs, eq(schema.jobs.id, r.jobId))
    .where(where)
    .orderBy(order === "asc" ? asc(r.dueAt) : desc(r.dueAt))
    .limit(limit);
}

/** Reminders still to come (or done ones with ?done=true), soonest first. */
export async function listReminders(query: ReminderQuery = {}): Promise<Reminder[]> {
  const q = schemas.reminderQuery.parse(query);
  const done = q.done === "true";
  const rows = await selectWithNames(and(eq(r.done, done)), done ? "desc" : "asc", done ? 100 : 500);
  return rows.map((x) => toApi(x.r, x));
}

export async function getReminder(id: string): Promise<Reminder> {
  const [row] = await selectWithNames(and(eq(r.id, id)));
  if (!row) throw notFound("Reminder");
  return toApi(row.r, row);
}

const links = (d: Partial<Record<"taskId" | "projectId" | "subscriptionId" | "courseId" | "jobId", string | null>>) => ({
  taskId: d.taskId ?? null,
  projectId: d.projectId ?? null,
  subscriptionId: d.subscriptionId ?? null,
  courseId: d.courseId ?? null,
  jobId: d.jobId ?? null,
});
const anyLink = (d: object) => ["taskId", "projectId", "subscriptionId", "courseId", "jobId"].some((k) => k in d && (d as Record<string, unknown>)[k] !== undefined);

export async function createReminder(input: ReminderInput): Promise<Reminder> {
  const data = schemas.reminderInput.parse(input);
  const db = await getDb();
  const [row] = await db
    .insert(r)
    .values({ title: data.title, notes: data.notes ?? null, dueAt: new Date(data.dueAt), repeat: data.repeat, repeatDays: data.repeat === "weekly" ? (data.repeatDays ?? null) : null, ...links(data) })
    .returning({ id: r.id });
  return getReminder(row!.id);
}

/** Edit a reminder. Moving its time makes it due again (sent once more); a new link replaces the old one. */
export async function updateReminder(id: string, patch: ReminderPatch): Promise<Reminder> {
  const data = schemas.reminderPatch.parse(patch);
  const db = await getDb();
  const values: Partial<typeof r.$inferInsert> = {
    title: data.title,
    notes: data.notes,
    repeat: data.repeat,
    repeatDays: data.repeatDays,
    done: data.done,
    ...(anyLink(data) ? links(data) : {}),
  };
  if (data.repeat && data.repeat !== "weekly") values.repeatDays = null;
  if (data.dueAt) {
    values.dueAt = new Date(data.dueAt);
    values.lastSentAt = null;
    if (data.done === undefined) values.done = false;
  }
  const [row] = await db.update(r).set(values).where(eq(r.id, id)).returning({ id: r.id });
  if (!row) throw notFound("Reminder");
  return getReminder(id);
}

export async function deleteReminder(id: string): Promise<void> {
  const db = await getDb();
  const gone = await db.delete(r).where(eq(r.id, id)).returning({ id: r.id });
  if (!gone.length) throw notFound("Reminder");
}

/** Where tapping the push opens the iPhone app. */
function urlFor(row: Row): string {
  if (row.subscriptionId) return `/subscription/${row.subscriptionId}`;
  if (row.courseId) return "/learning";
  if (row.taskId || row.projectId) return "/tasks";
  if (row.jobId) return "/more/work-days";
  return "/more/reminders";
}

/**
 * Cron, every 15 minutes: push each reminder that is due. One-time reminders are then done;
 * repeating ones move to their next time (missed ones are skipped, so a pause never sends a backlog).
 */
export async function sendDueReminders(now = new Date()): Promise<{ due: number; sent: number }> {
  const { timezone } = await getSettings();
  const rows = await selectWithNames(and(eq(r.done, false), lte(r.dueAt, now)));
  if (!rows.length) return { due: 0, sent: 0 };
  const db = await getDb();
  const notes: PushNote[] = [];
  for (const x of rows) {
    const link = linkOf(x.r, x);
    notes.push({ title: x.r.title, body: x.r.notes ?? (link?.label ? link.label : "Reminder"), url: urlFor(x.r) });
    const next = nextReminderAt(x.r.dueAt.toISOString(), x.r.repeat, x.r.repeatDays, timezone, now);
    await db
      .update(r)
      .set(next ? { dueAt: new Date(next), lastSentAt: now } : { done: true, lastSentAt: now })
      .where(eq(r.id, x.r.id));
  }
  const { sent } = await sendPush("reminders", notes);
  return { due: rows.length, sent };
}

/**
 * Bill and trial alerts made from Subscriptions and bills for the next `days` days.
 * The daily cron sends them 3 days before each due date (see sendSubscriptionAlerts).
 */
export async function automaticReminders(days = 60): Promise<AutoReminder[]> {
  const { timezone } = await getSettings();
  const today = todayIn(timezone);
  const until = addDays(today, days);
  const db = await getDb();
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.status, "active"));
  const out: AutoReminder[] = [];
  for (const s of subs) {
    const amount = s.amountVaries ? "amount varies" : formatMoney(hasPriceChange(s) ? s.lastChargedMinor! : s.amountMinor, s.currency);
    const alertOn = (d: string) => {
      const on = addDays(d, -DUE_SOON_DAYS);
      return on < today ? today : on;
    };
    if (s.trialEndsOn && s.trialEndsOn >= today) {
      if (s.trialEndsOn <= until) out.push({ kind: "trial", subscriptionId: s.id, title: `${s.name} trial ends: cancel or keep`, on: alertOn(s.trialEndsOn), detail: `Ends ${formatWeekdayDay(s.trialEndsOn, today)}, then ${amount}` });
      continue;
    }
    for (const due of dueDatesUntil(s, addDays(until, DUE_SOON_DAYS))) {
      const on = alertOn(due);
      if (on > until) break;
      out.push({ kind: "bill", subscriptionId: s.id, title: s.name, on, detail: `Due ${formatWeekdayDay(due, today)} · ${amount}` });
    }
  }
  return out.sort((a, b) => a.on.localeCompare(b.on) || a.title.localeCompare(b.title));
}
