import "server-only";
import { and, asc, desc, eq, gte, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import {
  addDays,
  daysBetween,
  formatMoney,
  formatTime,
  hourIn,
  monthDays,
  monthEnd,
  monthStart,
  sinceLabel,
  trimHour,
  weekStart,
  weekday,
  type AgendaItem,
  type ContactMessage,
  type Dashboard,
  type DashboardTask,
  type IsoDate,
} from "@life/domain";
import { getDb, schema } from "@/db";
import { getSettings } from "@/lib/settings";
import { listSavingsGoals, moneySummary, safeToSpend } from "@/lib/money";
import { reviewCount } from "@/lib/sms/pipeline";

const AREA_LABEL = { work: "Work", freelance: "Freelance", personal: "Personal", learning: "Learning" } as const;

/** Everything the Overview (web) and Home (iPhone) show, in one call. */
export async function getDashboard(): Promise<Dashboard> {
  const settings = await getSettings();
  const tz = settings.timezone;
  const [allowance, summary, review, messages, agenda, tasksToday, learning, savingsGoals] = await Promise.all([
    safeToSpend(),
    moneySummary(),
    reviewCount(),
    newMessages(),
    buildAgenda(tz),
    tasksForToday(tz),
    learningProgress(tz),
    listSavingsGoals(),
  ]);
  return {
    today: allowance.today,
    hour: hourIn(tz),
    allowance,
    money: {
      currency: summary.currency,
      spentMinor: summary.spentMinor,
      spendableMinor: summary.spendableMinor,
      savingRatePercent: summary.savingRatePercent,
      topCategories: summary.byCategory.filter((c) => c.spentMinor > 0).slice(0, 4),
    },
    reviewCount: review,
    newMessages: messages,
    agenda: agenda(allowance.today),
    tasksToday: tasksToday(allowance.today),
    learning,
    savingsGoals,
  };
}

// ---------- Portfolio messages ----------
async function newMessages(): Promise<Dashboard["newMessages"]> {
  const db = await getDb();
  const m = schema.contactMessages;
  const [[count], latest] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(m).where(eq(m.status, "new")),
    db.select().from(m).where(eq(m.status, "new")).orderBy(desc(m.createdAt)).limit(2),
  ]);
  return {
    count: count?.n ?? 0,
    latest: latest.map(
      (r): ContactMessage => ({
        id: r.id,
        siteId: r.siteId,
        name: r.name,
        email: r.email,
        projectType: r.projectType,
        budget: r.budget,
        body: r.body,
        status: r.status,
        projectId: r.projectId,
        createdAt: r.createdAt.toISOString(),
      }),
    ),
  };
}

// ---------- Today: work, reminders, bills ----------
type DayStatus = (typeof schema.workDays.$inferSelect)["status"];

/** Is the job worked on this day: an explicit mark wins, else the weekly schedule. */
function isWorkDay(date: IsoDate, scheduleDays: number[] | undefined, marks: Map<string, DayStatus>): boolean {
  const mark = marks.get(date);
  if (mark) return mark === "worked";
  return !!scheduleDays?.includes(weekday(date));
}

async function buildAgenda(tz: string) {
  const db = await getDb();
  // Loaded before "today" is known (it comes from safeToSpend); a wide window keeps one round trip.
  const nowMonth = monthStart(new Date().toISOString().slice(0, 10));
  const from = addDays(nowMonth, -31);
  const to = monthEnd(addDays(nowMonth, 40));
  const [jobs, marks, reminders, subs] = await Promise.all([
    db.select().from(schema.jobs).where(eq(schema.jobs.active, true)).orderBy(asc(schema.jobs.createdAt)),
    db.select().from(schema.workDays).where(and(gte(schema.workDays.day, from), lte(schema.workDays.day, to))),
    db
      .select()
      .from(schema.reminders)
      .where(and(eq(schema.reminders.done, false), lte(schema.reminders.dueAt, new Date(Date.now() + 2 * 86_400_000))))
      .orderBy(asc(schema.reminders.dueAt)),
    db.select().from(schema.subscriptions).where(eq(schema.subscriptions.status, "active")).orderBy(asc(schema.subscriptions.nextDueOn)),
  ]);

  return (today: IsoDate): AgendaItem[] => {
    const items: AgendaItem[] = [];

    for (const job of jobs) {
      const jobMarks = new Map(marks.filter((m) => m.jobId === job.id).map((m) => [m.day, m.status]));
      if (!isWorkDay(today, job.schedule?.days, jobMarks)) continue;
      const days = monthDays(today).filter((d) => isWorkDay(d, job.schedule?.days, jobMarks));
      const dayN = days.filter((d) => d <= today).length;
      const hours = job.schedule ? `${trimHour(job.schedule.start)} to ${trimHour(job.schedule.end)}` : "Worked today";
      items.push({ kind: "work", id: job.id, title: job.kind === "freelance" ? "Freelance" : `Work at ${job.name}`, detail: `${hours} · day ${dayN} of ${days.length}`, tone: "nile" });
    }

    for (const r of reminders) {
      const at = r.dueAt.toISOString();
      const local = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(r.dueAt);
      if (local > today) continue;
      items.push({ kind: "reminder", id: r.id, title: r.title, detail: local < today ? `Reminder, missed ${sinceLabel(local, today)}` : `Reminder at ${formatTime(at, tz)}`, tone: "brass" });
    }

    for (const s of subs) {
      const inDays = daysBetween(today, s.nextDueOn);
      if (inDays > 3) continue;
      const when = inDays < 0 ? `Overdue since ${sinceLabel(s.nextDueOn, today)}` : inDays === 0 ? "Due today" : inDays === 1 ? "Due tomorrow" : `Due in ${inDays} days`;
      items.push({ kind: "bill", id: s.id, title: s.name, detail: `${when} · ${formatMoney(s.amountMinor, s.currency)}`, tone: "coral" });
    }
    return items;
  };
}

// ---------- Tasks ----------
async function tasksForToday(tz: string) {
  const db = await getDb();
  const t = schema.tasks;
  const local = sql<string>`(${t.dueAt} at time zone ${tz})::date::text`;
  const doneLocal = sql<string>`(${t.completedAt} at time zone ${tz})::date::text`;
  const rows = await db
    .select({ task: t, projectName: schema.projects.name, area: schema.projects.area, dueLocal: local, doneLocal })
    .from(t)
    .leftJoin(schema.projects, eq(schema.projects.id, t.projectId))
    .where(and(isNotNull(t.dueAt), or(ne(t.status, "done"), sql`${t.completedAt} > now() - interval '1 day'`)))
    .orderBy(asc(t.dueAt))
    .limit(50);

  return (today: IsoDate): DashboardTask[] =>
    rows
      .filter((r) => (r.task.status === "done" ? r.doneLocal === today : r.dueLocal <= today))
      .slice(0, 6)
      .map(({ task, projectName, area, dueLocal }) => {
        const done = task.status === "done";
        const overdue = !done && dueLocal < today;
        const label = projectName ?? (area ? AREA_LABEL[area] : "Task");
        const time = formatTime(task.dueAt!.toISOString(), tz);
        const when = overdue ? `overdue since ${sinceLabel(dueLocal, today)}` : time === "00:00" ? "due today" : `due ${time}`;
        return { id: task.id, title: task.title, meta: `${label} · ${when}`, overdue, done };
      });
}

// ---------- Learning ----------
async function learningProgress(tz: string): Promise<Dashboard["learning"]> {
  const db = await getDb();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const [courses, week] = await Promise.all([
    db.select().from(schema.courses).orderBy(asc(schema.courses.phase), asc(schema.courses.position)),
    db
      .select({ minutes: sql<number>`coalesce(sum(${schema.studySessions.minutes}), 0)::int` })
      .from(schema.studySessions)
      .where(gte(schema.studySessions.studiedOn, weekStart(today))),
  ]);
  const phases = new Map<number, { phase: number; name: string; done: number; total: number; started: boolean }>();
  for (const c of courses) {
    const p = phases.get(c.phase) ?? { phase: c.phase, name: c.phaseName, done: 0, total: 0, started: false };
    p.total++;
    if (c.status === "done") p.done++;
    if (c.status !== "not_started") p.started = true;
    phases.set(c.phase, p);
  }
  const current = courses.find((c) => c.status === "in_progress");
  return {
    done: courses.filter((c) => c.status === "done").length,
    total: courses.length,
    minutesThisWeek: week[0]?.minutes ?? 0,
    phases: [...phases.values()],
    current: current ? { id: current.id, title: current.title, notes: current.notes } : null,
  };
}
