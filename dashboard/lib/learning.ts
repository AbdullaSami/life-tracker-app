import "server-only";
import { and, asc, desc, eq, gte, max, sql } from "drizzle-orm";
import { courseProgress, formatMinutes, hoursLeft, schemas, todayIn, weekStart, type Course, type CourseInput, type CoursePatch, type Phase, type PhaseInput, type PhasePatch, type LearningSummary, type StudySession, type StudySessionInput, type StudySessionPatch, type StudySessionQuery } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { sendPush } from "@/lib/push";
import { getSettings } from "@/lib/settings";

const c = schema.courses;
const ss = schema.studySessions;
const ph = schema.coursePhases;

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
  const [rows, logged, phases] = await Promise.all([
    db.select().from(c).orderBy(asc(c.phase), asc(c.position)),
    db.select({ courseId: ss.courseId, minutes: sql<number>`sum(${ss.minutes})::int` }).from(ss).groupBy(ss.courseId),
    db.select().from(ph),
  ]);
  const minutes = new Map(logged.map((l) => [l.courseId, l.minutes]));
  const names = new Map(phases.map((p) => [p.phase, p.name]));
  return rows.map((r) => toApiCourse({ ...r, phaseName: names.get(r.phase) ?? r.phaseName }, minutes.get(r.id) ?? 0));
}

export async function getCourse(id: string): Promise<Course> {
  const course = (await listCourses()).find((x) => x.id === id);
  if (!course) throw notFound("Course");
  return course;
}

const nextPosition = async (phase: number) => {
  const db = await getDb();
  const [r] = await db.select({ top: max(c.position) }).from(c).where(eq(c.phase, phase));
  return (r?.top ?? 0) + 1;
};

/** Title, who and where, link, estimate, sections, status, notes and phase. A course moved to another phase goes last there. */
export async function updateCourse(id: string, patch: CoursePatch): Promise<Course> {
  const data = schemas.coursePatch.parse(patch);
  const db = await getDb();
  const values: Partial<typeof c.$inferInsert> = { ...data };
  if (data.phase !== undefined) {
    const [current] = await db.select({ phase: c.phase }).from(c).where(eq(c.id, id));
    if (!current) throw notFound("Course");
    if (current.phase === data.phase) delete values.phase;
    else {
      const name = await phaseName(data.phase);
      if (!name) throw badRequest(`Phase ${data.phase} does not exist. Add it first.`);
      values.phaseName = name;
      values.position = await nextPosition(data.phase);
    }
  }
  const [row] = await db.update(c).set(values).where(eq(c.id, id)).returning({ id: c.id });
  if (!row) throw notFound("Course");
  return getCourse(id);
}

/** A new course goes last in its phase. */
export async function createCourse(input: CourseInput): Promise<Course> {
  const data = schemas.courseInput.parse(input);
  const name = await phaseName(data.phase);
  if (!name) throw badRequest(`Phase ${data.phase} does not exist. Add it first.`);
  const db = await getDb();
  const [row] = await db
    .insert(c)
    .values({ ...data, phaseName: name, position: await nextPosition(data.phase) })
    .returning({ id: c.id });
  return getCourse(row!.id);
}

/** The course and the study time logged on it. */
export async function deleteCourse(id: string): Promise<void> {
  const db = await getDb();
  const gone = await db.delete(c).where(eq(c.id, id)).returning({ id: c.id });
  if (!gone.length) throw notFound("Course");
}

// ---------- Phases ----------
async function phaseName(phase: number): Promise<string | null> {
  return (await listPhases()).find((p) => p.phase === phase)?.name ?? null;
}

/** Phases with their course counts: the ones you added, plus any a course still refers to. */
export async function listPhases(): Promise<Phase[]> {
  const db = await getDb();
  const [named, counted] = await Promise.all([
    db.select().from(ph),
    db.select({ phase: c.phase, name: sql<string>`min(${c.phaseName})`, n: sql<number>`count(*)::int` }).from(c).groupBy(c.phase),
  ]);
  const byNumber = new Map<number, Phase>();
  for (const k of counted) byNumber.set(k.phase, { phase: k.phase, name: k.name, courseCount: k.n });
  for (const p of named) byNumber.set(p.phase, { phase: p.phase, name: p.name, courseCount: byNumber.get(p.phase)?.courseCount ?? 0 });
  return [...byNumber.values()].sort((a, b) => a.phase - b.phase);
}

export async function createPhase(input: PhaseInput): Promise<Phase> {
  const data = schemas.phaseInput.parse(input);
  const existing = await listPhases();
  const number = data.phase ?? Math.max(0, ...existing.map((p) => p.phase)) + 1;
  if (existing.some((p) => p.phase === number)) throw badRequest(`Phase ${number} already exists`);
  const db = await getDb();
  await db.insert(ph).values({ phase: number, name: data.name });
  return { phase: number, name: data.name, courseCount: 0 };
}

export async function renamePhase(phase: number, patch: PhasePatch): Promise<Phase> {
  const data = schemas.phasePatch.parse(patch);
  const found = (await listPhases()).find((p) => p.phase === phase);
  if (!found) throw notFound("Phase");
  const db = await getDb();
  await db.insert(ph).values({ phase, name: data.name }).onConflictDoUpdate({ target: ph.phase, set: { name: data.name } });
  await db.update(c).set({ phaseName: data.name }).where(eq(c.phase, phase));
  return { ...found, name: data.name };
}

/** The phase, its courses and their study time. */
export async function deletePhase(phase: number): Promise<void> {
  if (!(await listPhases()).some((p) => p.phase === phase)) throw notFound("Phase");
  const db = await getDb();
  await db.delete(c).where(eq(c.phase, phase));
  await db.delete(ph).where(eq(ph.phase, phase));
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

/** Fix the minutes, the day or the note of a session. */
export async function updateStudySession(id: string, patch: StudySessionPatch): Promise<StudySession> {
  const data = schemas.studySessionPatch.parse(patch);
  const db = await getDb();
  const [row] = Object.keys(data).length
    ? await db.update(ss).set(data).where(eq(ss.id, id)).returning()
    : await db.select().from(ss).where(eq(ss.id, id));
  if (!row) throw notFound("Study session");
  return toApiSession(row);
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
