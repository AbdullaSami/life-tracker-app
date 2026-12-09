import type { WorkDayStatus } from "./enums";
import { monthDays, trimHour, WEEKDAYS, weekday, type IsoDate } from "./dates";

export type Schedule = { days: number[]; start: string; end: string };

export const workDayStatusLabel: Record<WorkDayStatus, string> = { worked: "Worked", off: "Off", leave: "Leave", holiday: "Holiday" };

const short = (d: number) => WEEKDAYS[d]!.slice(0, 3);

/** [0,1,2,3,4] -> "Sun to Thu", [0,2,3] -> "Sun, Tue, Wed", all -> "Every day" */
export function weekdaysLabel(days: readonly number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return "Every day";
  if (sorted.length === 0) return "No days";
  const consecutive = sorted.every((d, i) => i === 0 || d === sorted[i - 1]! + 1);
  if (consecutive && sorted.length >= 3) return `${short(sorted[0]!)} to ${short(sorted.at(-1)!)}`;
  return sorted.map(short).join(", ");
}

/** "Sun to Thu · 9:00 to 17:00", or "No fixed schedule" */
export function scheduleLabel(s: Schedule | null | undefined): string {
  if (!s || !s.days.length) return "No fixed schedule";
  return `${weekdaysLabel(s.days)} · ${trimHour(s.start)} to ${trimHour(s.end)}`;
}

/** Length of a shift in hours (an end before the start runs past midnight). */
export function shiftHours(s: Schedule): number {
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  let d = mins(s.end) - mins(s.start);
  if (d <= 0) d += 24 * 60;
  return d / 60;
}

/** Is the job worked that day: your mark wins, else the weekly schedule. */
export function isWorkDay(date: IsoDate, scheduleDays: readonly number[] | undefined, mark: WorkDayStatus | undefined): boolean {
  if (mark) return mark === "worked";
  return !!scheduleDays?.includes(weekday(date));
}

/**
 * What the calendar shows for a day: your mark, else scheduled days up to today count as worked,
 * future scheduled days show nothing yet, unscheduled days are off.
 */
export function dayState(date: IsoDate, today: IsoDate, scheduleDays: readonly number[] | undefined, mark: WorkDayStatus | undefined): WorkDayStatus | undefined {
  if (mark) return mark;
  if (scheduleDays?.includes(weekday(date))) return date <= today ? "worked" : undefined;
  return "off";
}

export type JobMonthSummary = {
  days: Record<IsoDate, WorkDayStatus>;
  worked: number;
  planned: number;
  leave: IsoDate[];
  holidays: IsoDate[];
  hours: number | null;
  summary: string;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * A job's month: the state of each day, days worked so far, days planned, leave and holidays, and a one-line summary:
 * "6 of 22 days · 1 leave" (day job), "4 evenings · 12 h" (evening job), "3 days · Silver Screen" (freelance).
 */
export function summarizeJobMonth(input: {
  kind: "employment" | "freelance";
  schedule: Schedule | null;
  month: IsoDate;
  today: IsoDate;
  marks: Map<IsoDate, WorkDayStatus>;
  notes?: Map<IsoDate, string>;
}): JobMonthSummary {
  const { schedule, month, today, marks } = input;
  const days: Record<IsoDate, WorkDayStatus> = {};
  let worked = 0;
  let planned = 0;
  const leave: IsoDate[] = [];
  const holidays: IsoDate[] = [];
  for (const d of monthDays(month)) {
    const mark = marks.get(d);
    const state = dayState(d, today, schedule?.days, mark);
    if (state) days[d] = state;
    if (isWorkDay(d, schedule?.days, mark)) {
      planned++;
      if (d <= today) worked++;
    }
    if (mark === "leave") leave.push(d);
    if (mark === "holiday") holidays.push(d);
  }
  const hours = schedule?.days.length ? worked * shiftHours(schedule) : null;

  let summary: string;
  if (input.kind === "freelance" || !schedule?.days.length) {
    const what = [...new Set([...(input.notes?.entries() ?? [])].filter(([d]) => marks.get(d) === "worked").map(([, n]) => n.trim()).filter(Boolean))];
    summary = [plural(worked, "day"), what.slice(0, 2).join(", ")].filter(Boolean).join(" · ");
  } else if (schedule.start >= "17:00") {
    summary = `${plural(worked, "evening")} · ${Math.round((hours ?? 0) * 10) / 10} h`;
  } else {
    summary = `${worked} of ${plural(planned, "day")}${leave.length ? ` · ${leave.length} leave` : ""}`;
  }
  return { days, worked, planned, leave, holidays, hours, summary };
}
