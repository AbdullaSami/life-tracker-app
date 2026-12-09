import { Suspense } from "react";
import { io } from "next/cache";
import { formatMinutes } from "@life/domain";
import { PageHeader, ProgressBar, StatTile } from "@/components/ui";
import { learningSummary, listCourses } from "@/lib/learning";
import { CourseTables, LearningProvider, LogStudyButton } from "./learning-client";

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
  const [courses, s] = await Promise.all([listCourses(), learningSummary()]);
  const goal = s.goalMinutesPerWeek;
  return (
    <LearningProvider courses={courses} currentId={s.current?.id ?? null} today={s.today}>
      <PageHeader kicker="Learning" title="Software engineering skills comeback plan" actions={<LogStudyButton />} />
      {courses.length === 0 ? (
        <div className="panel">
          <p className="t-body">No courses yet. Run <code>npm run db:seed</code>: it adds the 17 courses from db/seed-data/courses.json.</p>
        </div>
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
