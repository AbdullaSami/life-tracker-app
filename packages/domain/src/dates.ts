/**
 * Date helpers. Dates without time are ISO strings "YYYY-MM-DD" (Postgres `date`).
 * Calendars start on Sunday; Friday and Saturday are off by default.
 */

export type IsoDate = string;

export const DEFAULT_TIMEZONE = "Africa/Cairo";
export const DEFAULT_WEEKEND: readonly number[] = [5, 6]; // Fri, Sat (0 = Sunday)

export function isoDate(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

/** Today's calendar date in a timezone, as YYYY-MM-DD. */
export function todayIn(timezone: string = DEFAULT_TIMEZONE, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function parseIsoDate(d: IsoDate): Date {
  return new Date(`${d}T00:00:00Z`);
}

export function addDays(d: IsoDate, days: number): IsoDate {
  const date = parseIsoDate(d);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((parseIsoDate(to).getTime() - parseIsoDate(from).getTime()) / 86_400_000);
}

/** First day of the month: "2026-12-08" -> "2026-12-01" */
export function monthStart(d: IsoDate): IsoDate {
  return `${d.slice(0, 7)}-01`;
}

export function daysInMonth(d: IsoDate): number {
  const [y, m] = d.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthEnd(d: IsoDate): IsoDate {
  return `${d.slice(0, 7)}-${String(daysInMonth(d)).padStart(2, "0")}`;
}

export function addMonths(d: IsoDate, months: number): IsoDate {
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return isoDate(target);
}

/** All dates of the month containing d. */
export function monthDays(d: IsoDate): IsoDate[] {
  const start = monthStart(d);
  return Array.from({ length: daysInMonth(d) }, (_, i) => addDays(start, i));
}

/** 0 = Sunday */
export function weekday(d: IsoDate): number {
  return parseIsoDate(d).getUTCDay();
}

/** Three-letter month names (en-GB writes "Sept"; the design uses "Sep"). */
export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "8 Dec" */
export function formatDayMonth(d: IsoDate): string {
  return `${Number(d.slice(8, 10))} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]}`;
}

const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
/** "Tuesday, 8 December" (matches the screen kicker) */
export function formatLongDay(d: IsoDate): string {
  return longDay.format(parseIsoDate(d)).replace(/^(\w+) /, "$1, ");
}

export function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
/** "December 2026" */
export function formatMonth(d: IsoDate): string {
  return monthYear.format(parseIsoDate(monthStart(d)));
}

/** "Aug 2027" */
export function formatShortMonth(d: IsoDate): string {
  return `${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
}

/** "2026-12" or "2026-12-08" -> "2026-12-01"; anything else -> null. */
export function parseMonth(value: string | null | undefined): IsoDate | null {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])(-\d{2})?$/.test(value)) return null;
  return `${value.slice(0, 7)}-01`;
}

/** Minutes the timezone is ahead of UTC at that instant (Cairo: +120 or +180 in summer). */
function offsetMinutes(tz: string, at: Date): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/** ISO timestamp -> "2026-12-08T13:42" wall-clock time in tz (for <input type="datetime-local">). */
export function toLocalInput(iso: string, tz: string = DEFAULT_TIMEZONE): string {
  const at = new Date(iso);
  return new Date(at.getTime() + offsetMinutes(tz, at) * 60_000).toISOString().slice(0, 16);
}

/** "2026-12-08T13:42" wall-clock time in tz -> ISO timestamp (UTC). */
export function fromLocalInput(local: string, tz: string = DEFAULT_TIMEZONE): string {
  const guess = new Date(`${local.length === 16 ? local : local.slice(0, 16)}:00Z`);
  const first = new Date(guess.getTime() - offsetMinutes(tz, guess) * 60_000);
  // Second pass fixes times near a DST change
  return new Date(guess.getTime() - offsetMinutes(tz, first) * 60_000).toISOString();
}

const timeFmt = new Map<string, Intl.DateTimeFormat>();
/** "8 Dec, 13:42" in tz */
export function formatDayTime(iso: string, tz: string = DEFAULT_TIMEZONE): string {
  let f = timeFmt.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    timeFmt.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${Number(p.day)} ${MONTHS_SHORT[Number(p.month) - 1]}, ${p.hour}:${p.minute}`;
}

const hmFmt = new Map<string, Intl.DateTimeFormat>();
/** "15:00" in tz (24-hour, as in the design) */
export function formatTime(iso: string, tz: string = DEFAULT_TIMEZONE): string {
  let f = hmFmt.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    hmFmt.set(tz, f);
  }
  return f.format(new Date(iso));
}

/** Hour of day (0-23) in tz */
export function hourIn(tz: string = DEFAULT_TIMEZONE, now: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
}

/** "09:00" -> "9:00" (schedule times as the design writes them) */
export function trimHour(hhmm: string): string {
  return hhmm.replace(/^0(\d)/, "$1");
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** Sunday on or before d (weeks start on Sunday, like the calendars) */
export function weekStart(d: IsoDate): IsoDate {
  return addDays(d, -weekday(d));
}

/** "Monday" within the last 6 days, else "1 Dec" */
export function sinceLabel(d: IsoDate, today: IsoDate): string {
  const ago = daysBetween(d, today);
  if (ago === 1) return "yesterday";
  return ago > 1 && ago < 7 ? WEEKDAYS[weekday(d)]! : formatDayMonth(d);
}

/** Message list time: "10:24" today, "Yesterday", "Mon" this week, "28 Nov", "28 Nov 2025" in another year. */
export function shortWhen(iso: string, tz: string = DEFAULT_TIMEZONE, now: Date = new Date()): string {
  const day = todayIn(tz, new Date(iso));
  const today = todayIn(tz, now);
  const ago = daysBetween(day, today);
  if (ago <= 0) return formatTime(iso, tz);
  if (ago === 1) return "Yesterday";
  if (ago < 7) return WEEKDAYS[weekday(day)]!.slice(0, 3);
  return day.slice(0, 4) === today.slice(0, 4) ? formatDayMonth(day) : `${formatDayMonth(day)} ${day.slice(0, 4)}`;
}

/** "Fri 11 Dec", with the year when it is not this year's: "Sun 7 Mar 2027" */
export function formatWeekdayDay(d: IsoDate, today?: IsoDate): string {
  const base = `${WEEKDAYS[weekday(d)]!.slice(0, 3)} ${formatDayMonth(d)}`;
  return today && d.slice(0, 4) !== today.slice(0, 4) ? `${base} ${d.slice(0, 4)}` : base;
}

/** Midnight at the start of a day in tz, as an ISO timestamp (tasks due "on a day" with no time). */
export function dayStartIso(d: IsoDate, tz: string = DEFAULT_TIMEZONE): string {
  return fromLocalInput(`${d}T00:00`, tz);
}

/** "45 min", "1 h", "4.5 h" */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.round((minutes / 60) * 10) / 10;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
}
