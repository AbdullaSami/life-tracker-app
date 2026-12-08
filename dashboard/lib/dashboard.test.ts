import { beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { getDashboard } from "./dashboard";

// Tuesday 8 December 2026, 10:00 in Cairo
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-08T08:00:00Z"));

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  const [splendid] = await db
    .insert(schema.jobs)
    .values([
      { name: "Splendid Ads", kind: "employment", schedule: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" } },
      { name: "Out Of The Box", kind: "employment", schedule: { days: [2], start: "19:00", end: "22:00" } },
    ])
    .returning();
  // Leave on 3 Dec: 8 Dec is working day 5 (1, 2, 6, 7, 8) of 22 (23 Sun-Thu days minus the leave)
  await db.insert(schema.workDays).values([{ jobId: splendid!.id, day: "2026-12-03", status: "leave" }]);
  await db.insert(schema.reminders).values([
    { title: "Call with Silver Screen client", dueAt: new Date("2026-12-08T13:00:00Z") },
    { title: "Tomorrow's thing", dueAt: new Date("2026-12-09T08:00:00Z") },
  ]);
  await db.insert(schema.subscriptions).values([
    { name: "Internet bill, WE", kind: "bill", amountMinor: 69_000, nextDueOn: "2026-12-11" },
    { name: "Netflix", kind: "subscription", amountMinor: 26_000, nextDueOn: "2027-01-01" },
  ]);
  const [ootbProject] = await db.insert(schema.projects).values({ name: "Out Of The Box", area: "work" }).returning();
  await db.insert(schema.tasks).values([
    { title: "Send Silver Screen homepage draft", dueAt: new Date("2026-12-08T13:00:00Z"), projectId: null },
    { title: "Fix treasury balance report", dueAt: new Date("2026-12-07T08:00:00Z"), projectId: ootbProject!.id },
    { title: "Next week", dueAt: new Date("2026-12-15T08:00:00Z") },
  ]);
  const [c1] = await db
    .insert(schema.courses)
    .values([
      { phase: 1, phaseName: "CS foundations", position: 1, title: "Big O", status: "done" },
      { phase: 1, phaseName: "CS foundations", position: 2, title: "Master the Coding Interview", status: "in_progress", notes: "Section 7 of 18" },
      { phase: 2, phaseName: "Engineering craft", position: 1, title: "Clean Code" },
    ])
    .returning();
  await db.insert(schema.studySessions).values([
    { courseId: c1!.id, minutes: 270, studiedOn: "2026-12-07" },
    { courseId: c1!.id, minutes: 60, studiedOn: "2026-12-05" }, // last week
  ]);
  await db.insert(schema.contactMessages).values([
    { name: "Sara Mansour", email: "sara@example.com", body: "Booking site", status: "new" },
    { name: "Old", email: "o@example.com", body: "x", status: "read" },
  ]);
});

describe("dashboard", () => {
  it("words today's work days, reminders and bills", async () => {
    const d = await getDashboard();
    expect(d.today).toBe("2026-12-08");
    expect(d.hour).toBe(10);
    expect(d.agenda).toEqual([
      expect.objectContaining({ kind: "work", title: "Work at Splendid Ads", detail: "9:00 to 17:00 · day 5 of 22", tone: "nile" }),
      expect.objectContaining({ kind: "work", title: "Work at Out Of The Box", detail: "19:00 to 22:00 · day 2 of 5" }),
      expect.objectContaining({ kind: "reminder", title: "Call with Silver Screen client", detail: "Reminder at 15:00", tone: "brass" }),
      expect.objectContaining({ kind: "bill", title: "Internet bill, WE", detail: "Due in 3 days · 690 EGP", tone: "coral" }),
    ]);
  });

  it("lists tasks due today and overdue", async () => {
    const d = await getDashboard();
    expect(d.tasksToday.map((t) => [t.title, t.meta, t.overdue])).toEqual([
      ["Fix treasury balance report", "Out Of The Box · overdue since yesterday", true],
      ["Send Silver Screen homepage draft", "Task · due 15:00", false],
    ]);
  });

  it("summarises learning, messages and money", async () => {
    const d = await getDashboard();
    expect(d.learning).toMatchObject({ done: 1, total: 3, minutesThisWeek: 270, current: { title: "Master the Coding Interview", notes: "Section 7 of 18" } });
    expect(d.learning.phases).toEqual([
      { phase: 1, name: "CS foundations", done: 1, total: 2, started: true },
      { phase: 2, name: "Engineering craft", done: 0, total: 1, started: false },
    ]);
    expect(d.newMessages.count).toBe(1);
    expect(d.newMessages.latest[0]!.name).toBe("Sara Mansour");
    expect(d.reviewCount).toBe(0);
    expect(d.allowance.days).toHaveLength(31);
  });
});
