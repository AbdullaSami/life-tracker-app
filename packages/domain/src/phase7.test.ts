import { describe, expect, it } from "vitest";
import { dayStartIso, formatMinutes, formatWeekdayDay } from "./dates";
import { compareTasks, dueDayPresets, groupTasks, taskDueLabel, taskMeta, type TaskLike } from "./tasks";
import { courseHoursLabel, courseProgress, hoursLeft, phaseTitle, type CourseLike } from "./learning";
import { scheduleLabel, shiftHours, summarizeJobMonth, weekdaysLabel } from "./work";
import { nextReminderAt, reminderSection, reminderTone, reminderWhen, repeatLabel } from "./reminders";

const tz = "Africa/Cairo"; // UTC+2 in December
const today = "2026-12-09"; // a Wednesday
const at = (local: string) => new Date(`${local}:00+02:00`).toISOString();
const task = (over: Partial<TaskLike>): TaskLike => ({ status: "todo", priority: "normal", dueAt: null, completedAt: null, ...over });

describe("dates", () => {
  it("formats days, minutes and day starts", () => {
    expect(formatWeekdayDay("2026-12-11", today)).toBe("Fri 11 Dec");
    expect(formatWeekdayDay("2027-03-07", today)).toBe("Sun 7 Mar 2027");
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(270)).toBe("4.5 h");
    expect(formatMinutes(120)).toBe("2 h");
    expect(dayStartIso("2026-12-09", tz)).toBe("2026-12-08T22:00:00.000Z");
  });
});

describe("tasks", () => {
  it("words due dates", () => {
    expect(taskDueLabel(task({ dueAt: at("2026-12-09T00:00") }), today, tz)).toBe("today");
    expect(taskDueLabel(task({ dueAt: at("2026-12-09T15:00") }), today, tz)).toBe("today 15:00");
    expect(taskDueLabel(task({ dueAt: at("2026-12-10T00:00") }), today, tz)).toBe("tomorrow");
    expect(taskDueLabel(task({ dueAt: at("2026-12-11T00:00") }), today, tz)).toBe("Fri");
    expect(taskDueLabel(task({ dueAt: at("2026-12-21T00:00") }), today, tz)).toBe("Mon 21 Dec");
    expect(taskDueLabel(task({ dueAt: at("2026-12-07T00:00") }), today, tz)).toBe("due Monday");
    expect(taskDueLabel(task({ status: "done", completedAt: at("2026-12-07T18:00") }), today, tz)).toBe("7 Dec");
    expect(taskMeta(task({}), "Life app", today, tz)).toBe("Life app");
    expect(taskMeta(task({ dueAt: at("2026-12-09T00:00") }), null, today, tz)).toBe("No project · today");
  });
  it("groups and sorts", () => {
    const a = task({ dueAt: at("2026-12-07T00:00") });
    const b = task({ dueAt: at("2026-12-09T15:00") });
    const c = task({ dueAt: at("2026-12-09T15:00"), priority: "high" });
    const d = task({ dueAt: at("2026-12-12T00:00") });
    const e = task({});
    const f = task({ status: "done", completedAt: at("2026-12-08T10:00") });
    const g = groupTasks([e, d, c, b, a, f], today, tz);
    expect(g.overdue).toEqual([a]);
    expect(g.today).toEqual([c, b]);
    expect(g.upcoming).toEqual([d]);
    expect(g.someday).toEqual([e]);
    expect(g.done).toEqual([f]);
    expect(compareTasks(e, d)).toBeGreaterThan(0);
    expect(dueDayPresets(today).map((p) => p.day)).toEqual(["2026-12-09", "2026-12-10", "2026-12-13"]);
  });
});

describe("learning", () => {
  const c = (over: Partial<CourseLike>): CourseLike => ({ status: "not_started", hours: null, minutesLogged: 0, sectionsDone: null, sectionsTotal: null, provider: null, platform: null, ...over });
  it("words progress and hours", () => {
    expect(courseProgress(c({ sectionsDone: 7, sectionsTotal: 18 }))).toBe("section 7 of 18");
    expect(courseProgress(c({}))).toBeNull();
    expect(courseHoursLabel(c({ hours: 20, minutesLogged: 468 }))).toBe("20 h · 7.8 logged");
    expect(courseHoursLabel(c({ hours: 116 }))).toBe("116 h");
    expect(courseHoursLabel(c({ minutesLogged: 45 }))).toBe("— · 45 min logged");
    expect(phaseTitle(1, "CS foundations", 3, 7)).toBe("Phase 1 · CS foundations · 3 of 7 done");
    expect(phaseTitle(2, "Engineering craft", 0, 4)).toBe("Phase 2 · Engineering craft · 0 of 4");
  });
  it("adds up the hours left", () => {
    expect(hoursLeft([c({ hours: 20, minutesLogged: 468, status: "in_progress" }), c({ hours: 40, status: "done" }), c({}), c({ hours: 116 })])).toEqual({ hours: 128, withoutEstimate: 1 });
  });
});

describe("work days", () => {
  const day = { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" };
  it("words schedules", () => {
    expect(weekdaysLabel([0, 1, 2, 3, 4])).toBe("Sun to Thu");
    expect(weekdaysLabel([0, 2, 3])).toBe("Sun, Tue, Wed");
    expect(scheduleLabel(day)).toBe("Sun to Thu · 9:00 to 17:00");
    expect(scheduleLabel(null)).toBe("No fixed schedule");
    expect(shiftHours({ days: [], start: "22:00", end: "02:00" })).toBe(4);
  });
  it("summarises a day job's month", () => {
    // December 2026 has 23 Sun–Thu days; leave on the 24th, worked up to today (7 days: 1,2,3,6,7,8,9)
    const s = summarizeJobMonth({ kind: "employment", schedule: day, month: "2026-12-01", today, marks: new Map([["2026-12-24", "leave"]]) });
    expect(s.planned).toBe(22);
    expect(s.worked).toBe(7);
    expect(s.summary).toBe("7 of 22 days · 1 leave");
    expect(s.days["2026-12-01"]).toBe("worked");
    expect(s.days["2026-12-04"]).toBe("off"); // Friday
    expect(s.days["2026-12-10"]).toBeUndefined(); // scheduled, not yet
    expect(s.days["2026-12-24"]).toBe("leave");
    expect(s.hours).toBe(56);
  });
  it("summarises evening and freelance jobs", () => {
    const evening = summarizeJobMonth({ kind: "employment", schedule: { days: [0, 2, 3], start: "19:00", end: "22:00" }, month: today, today, marks: new Map([["2026-12-06", "off"]]) });
    expect(evening.summary).toBe("4 evenings · 12 h"); // Tue 1, Wed 2, Tue 8, Wed 9 (Sun 6 marked off)
    const free = summarizeJobMonth({
      kind: "freelance",
      schedule: null,
      month: today,
      today,
      marks: new Map([["2026-12-02", "worked"], ["2026-12-05", "worked"], ["2026-12-08", "worked"]]),
      notes: new Map([["2026-12-02", "Silver Screen"], ["2026-12-05", "Silver Screen"]]),
    });
    expect(free.summary).toBe("3 days · Silver Screen");
    expect(free.hours).toBeNull();
    expect(free.days["2026-12-03"]).toBe("off");
  });
});

describe("reminders", () => {
  it("words repeats and times", () => {
    expect(repeatLabel("none")).toBe("Once");
    expect(repeatLabel("weekly", [0, 1, 2, 3, 4])).toBe("Sun to Thu");
    expect(repeatLabel("weekly", [0])).toBe("Every Sunday");
    expect(repeatLabel("monthly")).toBe("Monthly");
    expect(reminderWhen(at("2026-12-09T15:00"), today, tz)).toBe("Today, 15:00");
    expect(reminderWhen(at("2026-12-11T10:00"), today, tz)).toBe("Fri 11 Dec, 10:00");
    expect(reminderSection("2026-12-09", today)).toBe("today");
    expect(reminderSection("2026-12-15", today)).toBe("week");
    expect(reminderSection("2026-12-27", today)).toBe("later");
    expect(reminderTone("subscription")).toBe("coral");
    expect(reminderTone(null)).toBe("brass");
  });
  it("finds the next occurrence at the same local time", () => {
    const after = new Date(at("2026-12-09T21:00"));
    expect(nextReminderAt(at("2026-12-09T20:30"), "none", null, tz, after)).toBeNull();
    expect(nextReminderAt(at("2026-12-09T20:30"), "daily", null, tz, after)).toBe(at("2026-12-10T20:30"));
    // Sun to Thu: Wed 9th -> Thu 10th -> (skip Fri, Sat) -> Sun 13th
    expect(nextReminderAt(at("2026-12-10T20:30"), "weekly", [0, 1, 2, 3, 4], tz, new Date(at("2026-12-10T21:00")))).toBe(at("2026-12-13T20:30"));
    expect(nextReminderAt(at("2026-12-09T20:30"), "weekly", null, tz, after)).toBe(at("2026-12-16T20:30"));
    // missed for weeks: skips to the first one in the future
    expect(nextReminderAt(at("2026-11-01T09:00"), "daily", null, tz, after)).toBe(at("2026-12-10T09:00"));
    expect(nextReminderAt(at("2026-01-31T10:00"), "monthly", null, tz, new Date(at("2026-02-01T00:00")))).toBe(at("2026-02-28T10:00"));
    expect(nextReminderAt(at("2026-01-31T10:00"), "monthly", null, tz, new Date(at("2026-03-01T00:00")))).toBe(at("2026-03-31T10:00"));
    expect(nextReminderAt(at("2026-03-07T10:00"), "yearly", null, tz, new Date(at("2026-03-08T00:00")))).toBe(at("2027-03-07T10:00"));
  });
});

describe("settings", async () => {
  const { crossedBudget, keyHint } = await import("./settings");
  const { schemas } = await import("./index");
  it("finds the budget threshold just crossed", () => {
    expect(crossedBudget(2_300, 2_450, 3_000)).toBe(80);
    expect(crossedBudget(2_450, 3_100, 3_000)).toBe(100);
    expect(crossedBudget(2_000, 3_100, 3_000)).toBe(100);
    expect(crossedBudget(2_500, 2_600, 3_000)).toBeNull();
    expect(crossedBudget(100, 200, 0)).toBeNull();
    expect(keyHint("lk_live_Ab3f9a")).toBe("••3f9a");
  });
  it("accepts a partial notifications patch", () => {
    expect(schemas.settingsPatch.safeParse({ notifications: { money: false } }).success).toBe(true);
    expect(schemas.settingsPatch.safeParse({ notifications: { nope: false } }).success).toBe(false);
  });
});
