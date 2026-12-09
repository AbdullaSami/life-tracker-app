import "server-only";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { courseProgress, formatMinutes, hoursLeft, schemas, todayIn, weekStart, type Course, type CoursePatch, type LearningSummary, type StudySession, type StudySessionInput, type StudySessionQuery } from "@life/domain";
import { getDb, schema } from "@/db";
import { notFound } from "@/lib/api";
import { sendPush } from "@/lib/push";
import { getSettings } from "@/lib/settings";

const c = schema.courses;
const ss = schema.studySessions;

const toApiCourse = (row: typeof c.$inferSelect, minutesLogged: number): Course => ({
  id: row.id,
  phase: row.phase,
  phaseName: row.phaseName,
  position: row.position,
  title: row.title,
  provider: row.provider,
  platform: row.platform,
  url: row.url,
  hours: row.hours,
  sectionsDone: row.sectionsDone,
  sectionsTotal: row.sectionsTotal,
  status: row.status,
  notes: row.notes,
  minutesLogged,
});

const toApiSession = (row: typeof ss.$inferSelect): StudySession => ({ id: row.id, courseId: row.courseId, minutes: row.minutes, studiedOn: row.studiedOn, note: row.note });

/** The courses by phase and position, with the minutes logged on each. */
export async function listCourses(): Promise<Course[]> {
  const db = await getDb();
  const [rows, logged] = await Promise.all([
    db.select().from(c).orderBy(asc(c.phase), asc(c.position)),
    db.select({ courseId: ss.courseId, minutes: sql<number>`sum(${ss.minutes})::int` }).from(ss).groupBy(ss.courseId),
  ]);
  const minutes = new Map(logged.map((l) => [l.courseId, l.minutes]));
  return rows.map((r) => toApiCourse(r, minutes.get(r.id) ?? 0));
}

export async function getCourse(id: string): Promise<Course> {
  const course = (await listCourses()).find((x) => x.id === id);
  if (!course) throw notFound("Course");
  return course;
}

/** Status, notes, link, estimate, sections. Reaching the last section does not finish the course: you do. */
export async function updateCourse(id: string, patch: CoursePatch): Promise<Course> {
  const data = schemas.coursePatch.parse(patch);
  const db = await getDb();
  const [row] = await db.update(c).set(data).where(eq(c.id, id)).returning({ id: c.id });
  if (!row) throw notFound("Course");
  return getCourse(id);
}

/** Courses done, time this week against the goal, hours left and the course you are on. */
export async function learningSummary(): Promise<LearningSummary> {
  const settings = await getSettings();
  const today = todayIn(settings.timezone);
  const db = await getDb();
  const [courses, week, lastStudied] = await Promise.all([
    listCourses(),
    db.select({ minutes: sql<number>`coalesce(sum(${ss.minutes}), 0)::int` }).from(ss).where(gte(ss.studiedOn, weekStart(today))),
    db.select({ courseId: ss.courseId }).from(ss).orderBy(desc(ss.studiedOn), desc(ss.createdAt)).limit(20),
  ]);
  const inProgress = courses.filter((x) => x.status === "in_progress");
  const recent = lastStudied.map((r) => inProgress.find((x) => x.id === r.courseId)).find(Boolean);
  const current = recent ?? inProgress[0] ?? null;
  const left = hoursLeft(courses);
  return {
    today,
    done: courses.filter((x) => x.status === "done").length,
    total: courses.length,
    minutesThisWeek: week[0]?.minutes ?? 0,
    goalMinutesPerWeek: settings.studyGoalMinutesPerWeek,
    knownHoursLeft: left.hours,
    withoutEstimate: left.withoutEstimate,
    current: current ? { id: current.id, title: current.title, progress: courseProgress(current) } : null,
  };
}

/** Log study time ("30 min on Master the Coding Interview"). A course not started yet moves to in progress. */
export async function logStudy(input: StudySessionInput): Promise<StudySession> {
  const data = schemas.studySessionInput.parse(input);
  const db = await getDb();
  const [course] = await db.select({ status: c.status }).from(c).where(eq(c.id, data.courseId));
  if (!course) throw notFound("Course");
  const studiedOn = data.studiedOn ?? todayIn((await getSettings()).timezone);
  const [row] = await db.insert(ss).values({ courseId: data.courseId, minutes: data.minutes, studiedOn, note: data.note ?? null }).returning();
  if (course.status === "not_started") await db.update(c).set({ status: "in_progress" }).where(eq(c.id, data.courseId));
  return toApiSession(row!);
}

export async function listStudySessions(query: StudySessionQuery = {}): Promise<StudySession[]> {
  const q = schemas.studySessionQuery.parse(query);
  const db = await getDb();
  const rows = await db
    .select()
    .from(ss)
    .where(and(q.course ? eq(ss.courseId, q.course) : undefined))
    .orderBy(desc(ss.studiedOn), desc(ss.createdAt))
    .limit(q.limit);
  return rows.map(toApiSession);
}

export async function deleteStudySession(id: string): Promise<void> {
  const db = await getDb();
  const gone = await db.delete(ss).where(eq(ss.id, id)).returning({ id: ss.id });
  if (!gone.length) throw notFound("Study session");
}

/**
 * Daily cron, mornings: "2.5 h of 6 h this week" with the course you are on, while the week is under the goal.
 * Nothing when there is no goal, no course in progress, or the goal is met.
 */
export async function sendLearningNudge(): Promise<{ sent: number }> {
  const s = await learningSummary();
  if (!s.goalMinutesPerWeek || !s.current || s.minutesThisWeek >= s.goalMinutesPerWeek) return { sent: 0 };
  const done = s.minutesThisWeek ? formatMinutes(s.minutesThisWeek) : "No time";
  const next = [s.current.title, s.current.progress].filter(Boolean).join(", ");
  return sendPush("learning", [{ title: `${done} of ${formatMinutes(s.goalMinutesPerWeek)} this week`, body: `Next: ${next}. Log 30 minutes today?`, url: "/learning" }]);
}
