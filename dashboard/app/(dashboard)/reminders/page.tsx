import { Suspense } from "react";
import { io } from "next/cache";
import { todayIn } from "@life/domain";
import { PageHeader } from "@/components/ui";
import { listCourses } from "@/lib/learning";
import { automaticReminders, listReminders } from "@/lib/reminders";
import { getSettings } from "@/lib/settings";
import { listSubscriptions } from "@/lib/subscriptions";
import { listProjects, listTasks } from "@/lib/tasks";
import { listJobs } from "@/lib/work";
import { RemindersView } from "./reminders-client";

export const metadata = { title: "Reminders" };

export default function RemindersPage() {
  return (
    <Suspense fallback={<PageHeader kicker="Sent as push notifications to your iPhone" title="Reminders" />}>
      <Reminders />
    </Suspense>
  );
}

async function Reminders() {
  await io(); // worded against today
  const [reminders, done, automatic, settings, tasks, projects, subs, courses, jobs] = await Promise.all([
    listReminders(),
    listReminders({ done: "true" }),
    automaticReminders(),
    getSettings(),
    listTasks({ doneDays: 0 }),
    listProjects(),
    listSubscriptions({ status: "active" }),
    listCourses(),
    listJobs(),
  ]);
  const options = {
    task: tasks.map((t) => ({ id: t.id, label: t.title })),
    project: projects.filter((p) => p.status === "active" || p.status === "on_hold").map((p) => ({ id: p.id, label: p.name })),
    subscription: subs.map((s) => ({ id: s.id, label: s.name })),
    course: courses.filter((c) => c.status !== "done").map((c) => ({ id: c.id, label: c.title })),
    job: jobs.map((j) => ({ id: j.id, label: j.name })),
  };
  return (
    <RemindersView
      reminders={reminders}
      done={done.slice(0, 10)}
      automatic={automatic}
      today={todayIn(settings.timezone)}
      tz={settings.timezone}
      pushOn={settings.notifications.reminders !== false}
      options={options}
    />
  );
}
