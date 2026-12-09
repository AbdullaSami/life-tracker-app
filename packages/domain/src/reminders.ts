import type { ReminderRepeat } from "./enums";
import { addDays, addMonths, daysBetween, formatTime, formatWeekdayDay, fromLocalInput, todayIn, toLocalInput, weekday, WEEKDAYS, type IsoDate } from "./dates";
import { weekdaysLabel } from "./work";
import type { ReminderLinkKind } from "./schemas";


/** "Once", "Daily", "Sun to Thu", "Every Sunday", "Weekly", "Monthly", "Yearly" */
export function repeatLabel(repeat: ReminderRepeat, repeatDays?: readonly number[] | null): string {
  switch (repeat) {
    case "none":
      return "Once";
    case "daily":
      return "Daily";
    case "weekly":
      if (!repeatDays?.length) return "Weekly";
      return repeatDays.length === 1 ? `Every ${WEEKDAYS[repeatDays[0]!]}` : weekdaysLabel(repeatDays);
    case "monthly":
      return "Monthly";
    case "yearly":
      return "Yearly";
  }
}

/**
 * The next time a repeating reminder is due after `after`, at the same wall-clock time in tz.
 * Null for one-time reminders. Missed occurrences are skipped (one push, not a backlog).
 */
export function nextReminderAt(dueAt: string, repeat: ReminderRepeat, repeatDays: readonly number[] | null | undefined, tz: string, after: Date): string | null {
  if (repeat === "none") return null;
  const local = toLocalInput(dueAt, tz);
  const first = local.slice(0, 10);
  const time = local.slice(11, 16);
  const days = repeat === "weekly" && repeatDays?.length ? new Set(repeatDays) : null;
  let day = first;
  for (let k = 1; k < 5000; k++) {
    if (repeat === "daily") day = addDays(day, 1);
    else if (repeat === "weekly") {
      if (days) {
        do day = addDays(day, 1);
        while (!days.has(weekday(day)));
      } else day = addDays(day, 7);
    } else day = addMonths(first, repeat === "monthly" ? k : 12 * k); // from the first day, so the 31st stays the 31st
    const at = fromLocalInput(`${day}T${time}`, tz);
    if (new Date(at) > after) return at;
  }
  return null;
}

/** "Today, 15:00", "Tomorrow, 09:00", "Fri 11 Dec, 10:00", "Sun 7 Mar 2027, 10:00" */
export function reminderWhen(dueAt: string, today: IsoDate, tz: string): string {
  const day = todayIn(tz, new Date(dueAt));
  const n = daysBetween(today, day);
  const label = n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : formatWeekdayDay(day, today);
  return `${label}, ${formatTime(dueAt, tz)}`;
}

/** Dot colour for what a reminder is linked to: brass project or trial, coral bill, lapis learning, nile work. */
export function reminderTone(kind: ReminderLinkKind | "bill" | "trial" | null | undefined): "brass" | "coral" | "lapis" | "nile" {
  switch (kind) {
    case "subscription":
    case "bill":
      return "coral";
    case "course":
      return "lapis";
    case "job":
      return "nile";
    default:
      return "brass";
  }
}

/** Which list section a day falls in: today (or missed), this week (next 7 days), later. */
export function reminderSection(day: IsoDate, today: IsoDate): "today" | "week" | "later" {
  const n = daysBetween(today, day);
  if (n <= 0) return "today";
  return n <= 7 ? "week" : "later";
}

export const reminderLinkLabel: Record<ReminderLinkKind, string> = { task: "Task", project: "Project", subscription: "Bill", course: "Learning", job: "Job" };
