import type { ProjectArea, ProjectStatus, TaskPriority, TaskStatus } from "./enums";
import { addDays, daysBetween, formatDayMonth, formatTime, formatWeekdayDay, sinceLabel, todayIn, weekday, WEEKDAYS, type IsoDate } from "./dates";

export type TaskLike = { status: TaskStatus; priority: TaskPriority; dueAt: string | null; completedAt: string | null };
export type TaskBucket = "overdue" | "today" | "upcoming" | "someday" | "done";

export const projectAreaLabel: Record<ProjectArea, string> = { work: "Work", freelance: "Freelance", personal: "Personal", learning: "Learning" };
export const projectStatusLabel: Record<ProjectStatus, string> = { active: "Active", on_hold: "On hold", done: "Done", archived: "Archived" };
export const taskStatusLabel: Record<TaskStatus, string> = { todo: "To do", doing: "Doing", done: "Done" };
export const taskPriorityLabel: Record<TaskPriority, string> = { low: "Low", normal: "Normal", high: "High" };

/** The local day a task is due on, or null. */
export const taskDueDay = (t: Pick<TaskLike, "dueAt">, tz: string): IsoDate | null => (t.dueAt ? todayIn(tz, new Date(t.dueAt)) : null);

/** A due time of exactly midnight means "on that day" with no time. */
const dueTime = (t: Pick<TaskLike, "dueAt">, tz: string): string | null => {
  if (!t.dueAt) return null;
  const time = formatTime(t.dueAt, tz);
  return time === "00:00" ? null : time;
};

export function taskBucket(t: TaskLike, today: IsoDate, tz: string): TaskBucket {
  if (t.status === "done") return "done";
  const day = taskDueDay(t, tz);
  if (!day) return "someday";
  if (day < today) return "overdue";
  return day === today ? "today" : "upcoming";
}

/**
 * When a task is due, as the lists word it:
 * "due Monday" (overdue), "today", "today 15:00", "tomorrow", "Fri", "Mon 21 Dec"; done tasks: the day they were done.
 */
export function taskDueLabel(t: TaskLike, today: IsoDate, tz: string): string {
  if (t.status === "done") return t.completedAt ? formatDayMonth(todayIn(tz, new Date(t.completedAt))) : "done";
  const day = taskDueDay(t, tz);
  if (!day) return "";
  const time = dueTime(t, tz);
  const at = (label: string) => (time ? `${label} ${time}` : label);
  const n = daysBetween(today, day);
  if (n < 0) return `due ${sinceLabel(day, today)}`;
  if (n === 0) return at("today");
  if (n === 1) return at("tomorrow");
  if (n < 7) return at(WEEKDAYS[weekday(day)]!.slice(0, 3));
  return at(formatWeekdayDay(day, today));
}

/** "Silver Screen site · today 15:00" */
export function taskMeta(t: TaskLike, projectName: string | null | undefined, today: IsoDate, tz: string): string {
  return [projectName ?? "No project", taskDueLabel(t, today, tz)].filter(Boolean).join(" · ");
}

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, normal: 1, low: 2 };

/** Earliest due first (no date last), then high priority first. Done tasks: most recently done first. */
export function compareTasks(a: TaskLike, b: TaskLike): number {
  if (a.status === "done" && b.status === "done") return (b.completedAt ?? "").localeCompare(a.completedAt ?? "");
  if (a.dueAt !== b.dueAt) {
    if (!a.dueAt) return 1;
    if (!b.dueAt) return -1;
    const byDue = a.dueAt.localeCompare(b.dueAt);
    if (byDue) return byDue;
  }
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
}

export function groupTasks<T extends TaskLike>(tasks: T[], today: IsoDate, tz: string): Record<TaskBucket, T[]> {
  const out: Record<TaskBucket, T[]> = { overdue: [], today: [], upcoming: [], someday: [], done: [] };
  for (const t of [...tasks].sort(compareTasks)) out[taskBucket(t, today, tz)].push(t);
  return out;
}

/** Quick due dates for the add-task sheet: today, tomorrow, next Sunday (the week starts on Sunday). */
export function dueDayPresets(today: IsoDate): { label: string; day: IsoDate }[] {
  return [
    { label: "Today", day: today },
    { label: "Tomorrow", day: addDays(today, 1) },
    { label: "Next week", day: addDays(today, 7 - weekday(today)) },
  ];
}
