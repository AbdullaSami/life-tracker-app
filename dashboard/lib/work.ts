import "server-only";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { monthEnd, monthStart, schemas, summarizeJobMonth, todayIn, type IsoDate, type Job, type JobInput, type JobPatch, type WorkDay, type WorkDayInput, type WorkMonth } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { getSettings } from "@/lib/settings";

const j = schema.jobs;
const wd = schema.workDays;

const toApiJob = (row: typeof j.$inferSelect): Job => ({ id: row.id, name: row.name, kind: row.kind, color: row.color, schedule: row.schedule ?? null, active: row.active });

/** Jobs in the order they were added; active ones only unless `all`. */
export async function listJobs(all = false): Promise<Job[]> {
  const db = await getDb();
  const rows = await db.select().from(j).where(all ? undefined : eq(j.active, true)).orderBy(asc(j.createdAt));
  return rows.map(toApiJob);
}

export async function createJob(input: JobInput): Promise<Job> {
  const data = schemas.jobInput.parse(input);
  const db = await getDb();
  const [row] = await db.insert(j).values({ ...data, color: data.color ?? null, schedule: data.schedule ?? null }).returning();
  return toApiJob(row!);
}

export async function updateJob(id: string, patch: JobPatch): Promise<Job> {
  const data = schemas.jobPatch.parse(patch);
  const db = await getDb();
  const [row] = await db.update(j).set(data).where(eq(j.id, id)).returning();
  if (!row) throw notFound("Job");
  return toApiJob(row);
}

/** The month for every active job: each day's state, days worked and planned, leave, hours and a summary line. */
export async function workMonth(month?: string): Promise<WorkMonth> {
  const { timezone } = await getSettings();
  const today = todayIn(timezone);
  const first = monthStart(month ? (month.length === 7 ? `${month}-01` : month) : today);
  const db = await getDb();
  const [jobs, marks] = await Promise.all([
    listJobs(),
    db.select().from(wd).where(and(gte(wd.day, first), lte(wd.day, monthEnd(first)))),
  ]);
  return {
    month: first,
    today,
    jobs: jobs.map((job) => {
      const mine = marks.filter((m) => m.jobId === job.id);
      const notes = new Map(mine.filter((m) => m.note).map((m) => [m.day, m.note!]));
      const s = summarizeJobMonth({ kind: job.kind, schedule: job.schedule, month: first, today, marks: new Map(mine.map((m) => [m.day, m.status])), notes });
      return {
        job,
        days: s.days,
        marked: mine.map((m) => m.day).sort(),
        notes: Object.fromEntries(notes),
        worked: s.worked,
        planned: s.planned,
        leave: s.leave,
        holidays: s.holidays,
        hours: s.hours,
        summary: s.summary,
      };
    }),
  };
}

/** Mark a day worked, off, leave or holiday for a job; status null clears it back to the schedule. */
export async function setWorkDay(day: IsoDate, input: WorkDayInput): Promise<WorkDay | undefined> {
  if (!schemas.dateString.safeParse(day).success) throw badRequest("The date must look like 2026-12-09");
  const data = schemas.workDayInput.parse(input);
  const db = await getDb();
  const [job] = await db.select({ id: j.id }).from(j).where(eq(j.id, data.jobId));
  if (!job) throw notFound("Job");
  if (data.status === null) {
    await db.delete(wd).where(and(eq(wd.jobId, data.jobId), eq(wd.day, day)));
    return undefined;
  }
  const values = { jobId: data.jobId, day, status: data.status, note: data.note ?? null };
  const [row] = await db
    .insert(wd)
    .values(values)
    .onConflictDoUpdate({ target: [wd.jobId, wd.day], set: { status: values.status, ...(data.note !== undefined ? { note: values.note } : {}) } })
    .returning();
  return { id: row!.id, jobId: row!.jobId, day: row!.day, status: row!.status, note: row!.note };
}
