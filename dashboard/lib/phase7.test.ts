import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createProject, createTask, deleteProject, listProjects, listTasks, updateTask } from "./tasks";
import { learningSummary, listCourses, logStudy, updateCourse } from "./learning";
import { listJobs, setWorkDay, updateJob, workMonth } from "./work";
import { automaticReminders, createReminder, listReminders, sendDueReminders, updateReminder } from "./reminders";
import { createSubscription } from "./subscriptions";

// Wednesday 9 December 2026, 12:00 in Cairo
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
const at = (local: string) => new Date(`${local}:00+02:00`).toISOString();

let db: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  await db.insert(schema.courses).values([
    { phase: 1, phaseName: "CS foundations", position: 1, title: "Discrete Mathematics", platform: "Coursera", hours: 116 },
    { phase: 1, phaseName: "CS foundations", position: 2, title: "Master the Coding Interview", platform: "Udemy", hours: 20, status: "in_progress", sectionsDone: 7, sectionsTotal: 18 },
    { phase: 2, phaseName: "Engineering craft", position: 1, title: "Clean Code", status: "done", hours: 7 },
    { phase: 2, phaseName: "Engineering craft", position: 2, title: "Algorithms Specialization" },
  ]);
  await db.insert(schema.jobs).values([
    { name: "Splendid Ads", kind: "employment", schedule: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" } },
    { name: "Freelance", kind: "freelance" },
  ]);
});

describe("projects and tasks", () => {
  it("counts open tasks and keeps tasks when a project goes", async () => {
    const site = await createProject({ name: "Silver Screen site", area: "freelance" });
    const a = await createTask({ title: "Send homepage draft", projectId: site.id, dueAt: at("2026-12-09T15:00") });
    await createTask({ title: "Write copy", projectId: site.id });
    const loose = await createTask({ title: "Pay internet bill" });
    await updateTask(loose.id, { status: "done" });
    expect((await listProjects()).find((p) => p.id === site.id)?.openTaskCount).toBe(2);

    await updateTask(a.id, { status: "done" });
    expect((await listProjects())[0]?.openTaskCount).toBe(1);
    expect((await listTasks({ project: site.id })).map((t) => t.title).sort()).toEqual(["Send homepage draft", "Write copy"]);
    expect((await listTasks({ doneDays: 0 })).map((t) => t.title)).toEqual(["Write copy"]);

    await deleteProject(site.id);
    const left = await listTasks();
    expect(left.every((t) => t.projectId === null)).toBe(true);
    expect(left).toHaveLength(3);
  });
});

describe("learning", () => {
  it("logs study time, starts a course and sums up the week", async () => {
    const courses = await listCourses();
    const discrete = courses.find((c) => c.title === "Discrete Mathematics")!;
    const coding = courses.find((c) => c.title === "Master the Coding Interview")!;
    await logStudy({ courseId: coding.id, minutes: 90 });
    await logStudy({ courseId: coding.id, minutes: 30, studiedOn: "2026-12-01" }); // last week
    await logStudy({ courseId: discrete.id, minutes: 45 });

    const after = await listCourses();
    expect(after.find((c) => c.id === discrete.id)?.status).toBe("in_progress");
    expect(after.find((c) => c.id === coding.id)?.minutesLogged).toBe(120);

    const s = await learningSummary();
    expect(s).toMatchObject({ done: 1, total: 4, minutesThisWeek: 135, goalMinutesPerWeek: 360, withoutEstimate: 1 });
    // Discrete 116 - 0.75, Coding 20 - 2 -> 133.25
    expect(s.knownHoursLeft).toBe(133);
    expect(s.current?.title).toBe("Discrete Mathematics"); // studied most recently

    await updateCourse(coding.id, { sectionsDone: 8 });
    await logStudy({ courseId: coding.id, minutes: 10 });
    expect((await learningSummary()).current).toMatchObject({ title: "Master the Coding Interview", progress: "section 8 of 18" });
  });
});

describe("work days", () => {
  it("summarises the month and clears a mark back to the schedule", async () => {
    const [splendid, freelance] = await listJobs();
    await setWorkDay("2026-12-24", { jobId: splendid!.id, status: "leave" });
    await setWorkDay("2026-12-03", { jobId: splendid!.id, status: "off" });
    await setWorkDay("2026-12-05", { jobId: freelance!.id, status: "worked", note: "Silver Screen" });

    let month = await workMonth("2026-12");
    let s = month.jobs.find((j) => j.job.id === splendid!.id)!;
    expect(s.summary).toBe("6 of 21 days · 1 leave");
    expect(s.days["2026-12-03"]).toBe("off");
    expect(s.marked).toEqual(["2026-12-03", "2026-12-24"]);
    expect(month.jobs.find((j) => j.job.id === freelance!.id)?.summary).toBe("1 day · Silver Screen");

    await setWorkDay("2026-12-03", { jobId: splendid!.id, status: null });
    month = await workMonth("2026-12");
    s = month.jobs.find((j) => j.job.id === splendid!.id)!;
    expect(s.summary).toBe("7 of 22 days · 1 leave");
    expect(s.days["2026-12-03"]).toBe("worked");

    await updateJob(freelance!.id, { active: false });
    expect((await workMonth("2026-12")).jobs).toHaveLength(1);
  });
});

describe("reminders", () => {
  it("lists with links, sends due ones and moves repeating ones on", async () => {
    const [job] = await listJobs();
    const once = await createReminder({ title: "Call with Silver Screen client", dueAt: at("2026-12-09T11:30") });
    const study = await createReminder({ title: "Study session", dueAt: at("2026-12-09T08:00"), repeat: "weekly", repeatDays: [0, 1, 2, 3, 4] });
    const invoice = await createReminder({ title: "Send invoice", dueAt: at("2026-12-13T09:00"), repeat: "monthly", jobId: job!.id });
    expect(invoice.linkedTo).toEqual({ kind: "job", id: job!.id, label: "Splendid Ads" });
    await expect(createReminder({ title: "Two links", dueAt: at("2026-12-13T09:00"), jobId: job!.id, courseId: job!.id })).rejects.toThrow();

    expect(await sendDueReminders()).toMatchObject({ due: 2 });
    const left = await listReminders();
    expect(left.map((r) => r.title)).toEqual(["Study session", "Send invoice"]);
    expect(left[0]!.dueAt).toBe(at("2026-12-10T08:00"));
    expect((await listReminders({ done: "true" })).map((r) => r.id)).toEqual([once.id]);
    expect(await sendDueReminders()).toMatchObject({ due: 0 });

    // Moving the time makes a sent one due again
    const moved = await updateReminder(once.id, { dueAt: at("2026-12-10T15:00") });
    expect(moved).toMatchObject({ done: false, lastSentAt: null });
    const unlinked = await updateReminder(invoice.id, { jobId: null });
    expect(unlinked.linkedTo).toBeNull();
    void study;
  });

  it("lists bill and trial alerts from subscriptions", async () => {
    await createSubscription({ name: "Internet bill, WE", kind: "bill", amountMinor: 69_000, cycle: "monthly", nextDueOn: "2026-12-14" });
    await createSubscription({ name: "Spotify", kind: "subscription", amountMinor: 9_999, cycle: "monthly", nextDueOn: "2026-12-30", trialEndsOn: "2026-12-30" });
    const auto = await automaticReminders(40);
    expect(auto[0]).toMatchObject({ kind: "bill", title: "Internet bill, WE", on: "2026-12-11", detail: "Due Mon 14 Dec · 690 EGP" });
    expect(auto.find((a) => a.kind === "trial")).toMatchObject({ title: "Spotify trial ends: cancel or keep", on: "2026-12-27" });
    expect(auto.filter((a) => a.title === "Internet bill, WE").map((a) => a.on)).toEqual(["2026-12-11", "2027-01-11"]);
    expect(await db.select().from(schema.reminders).where(eq(schema.reminders.done, false))).toHaveLength(3);
  });
});
