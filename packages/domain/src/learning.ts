import type { CourseStatus } from "./enums";
import { formatMinutes } from "./dates";

export type CourseLike = {
  status: CourseStatus;
  hours: number | null;
  minutesLogged: number;
  sectionsDone: number | null;
  sectionsTotal: number | null;
  provider: string | null;
  platform: string | null;
};

export const courseStatusLabel: Record<CourseStatus, string> = { not_started: "Not started", in_progress: "In progress", done: "Done" };
export const courseStatusTone = { not_started: "neutral", in_progress: "lapis", done: "nile" } as const satisfies Record<CourseStatus, string>;
/** Tapping the status badge moves it on: not started → in progress → done → not started. */
export const nextCourseStatus: Record<CourseStatus, CourseStatus> = { not_started: "in_progress", in_progress: "done", done: "not_started" };

/** "Udemy · Andrei Neagoie" */
export const courseSource = (c: Pick<CourseLike, "platform" | "provider">): string => [c.platform, c.provider].filter(Boolean).join(" · ");

/** "section 7 of 18" */
export function courseProgress(c: Pick<CourseLike, "sectionsDone" | "sectionsTotal">): string | null {
  return c.sectionsTotal ? `section ${c.sectionsDone ?? 0} of ${c.sectionsTotal}` : null;
}

/** "20 h · 7.8 logged", "116 h", "— · 45 min logged" */
export function courseHoursLabel(c: Pick<CourseLike, "hours" | "minutesLogged">): string {
  const est = c.hours ? `${c.hours} h` : "—";
  if (!c.minutesLogged) return est;
  const logged = c.minutesLogged < 60 ? formatMinutes(c.minutesLogged) : formatMinutes(c.minutesLogged).replace(/ h$/, "");
  return `${est} · ${logged} logged`;
}

/** Estimated hours left in courses not done (estimate minus time logged), and how many have no estimate. */
export function hoursLeft(courses: CourseLike[]): { hours: number; withoutEstimate: number } {
  let hours = 0;
  let withoutEstimate = 0;
  for (const c of courses) {
    if (c.status === "done") continue;
    if (c.hours == null) withoutEstimate++;
    else hours += Math.max(0, c.hours - c.minutesLogged / 60);
  }
  return { hours: Math.round(hours), withoutEstimate };
}

/** Phase heading: "Phase 1 · CS foundations · 3 of 7 done" */
export function phaseTitle(phase: number, name: string, done: number, total: number): string {
  return `Phase ${phase} · ${name} · ${done} of ${total}${done ? " done" : ""}`;
}
