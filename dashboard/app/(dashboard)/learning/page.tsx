import { Suspense } from "react";
import { io } from "next/cache";
import { formatMinutes } from "@life/domain";
import { PageHeader, ProgressBar, StatTile } from "@/components/ui";
import { learningSummary, listCourses, listPhases } from "@/lib/learning";
import { CourseTables, LearningActions, LearningProvider } from "./learning-client";

export const metadata = { title: "Learning" };

export default function LearningPage() {
  return (
    <Suspense fallback={<PageHeader kicker="Learning" title="Software engineering skills comeback plan" />}>
      <Learning />
    </Suspense>
  );
}

async function Learning() {
  await io(); // "this week" depends on today
  const [courses, phases, s] = await Promise.all([listCourses(), listPhases(), learningSummary()]);
  const goal = s.goalMinutesPerWeek;
  return (
    <LearningProvider courses={courses} phases={phases} currentId={s.current?.id ?? null} today={s.today}>
      <PageHeader kicker="Learning" title="Software engineering skills comeback plan" actions={<LearningActions />} />
      {courses.length === 0 ? (
        <>
          <div className="panel">
            <p className="t-body">{phases.length ? "No courses yet. Add one to a phase below." : "Nothing here yet. Add a phase, then the courses in it."}</p>
          </div>
          <CourseTables />
        </>
      ) : (
        <>
          <div className="stats" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
            <StatTile label="Courses done" value={`${s.done}`} unit={`of ${s.total}`} />
            <div className="stat">
              <span className="stat__label">This week</span>
              <span className="stat__value">{s.minutesThisWeek ? formatMinutes(s.minutesThisWeek) : "0 h"}</span>
              <span className="stat__unit">{goal ? `goal ${formatMinutes(goal)}` : "no weekly goal"}</span>
              {goal > 0 && <ProgressBar share={(s.minutesThisWeek / goal) * 100} tone="lapis" label="Study time this week against the goal" />}
            </div>
            <StatTile
              label="Known hours left"
              value={`${s.knownHoursLeft} h`}
              unit={s.withoutEstimate ? `${s.withoutEstimate} ${s.withoutEstimate === 1 ? "course has" : "courses have"} no estimate` : "every course has an estimate"}
            />
            <StatTile label="Studying now" value={<span className="t-body-m">{s.current?.title ?? "Nothing in progress"}</span>} unit={s.current?.progress ?? undefined} />
          </div>
          <CourseTables />
        </>
      )}
    </LearningProvider>
  );
}
