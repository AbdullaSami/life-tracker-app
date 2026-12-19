import { Suspense } from "react";
import { io } from "next/cache";
import { todayIn } from "@life/domain";
import { PageHeader } from "@/components/ui";
import { getSettings } from "@/lib/settings";
import { listMilestones } from "@/lib/collections";
import { listProjects, listTasks } from "@/lib/tasks";
import { TasksView } from "./tasks-client";

export const metadata = { title: "Projects and tasks" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function TasksPage({ searchParams }: PageProps<"/tasks">) {
  return (
    <Suspense fallback={<PageHeader title="Projects and tasks" />}>
      <Tasks searchParams={searchParams} />
    </Suspense>
  );
}

async function Tasks({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  await io(); // due dates are worded against today
  const [tasks, projects, milestones, settings] = await Promise.all([listTasks(), listProjects(), listMilestones(), getSettings()]);
  const project = one(sp.project);
  return (
    <TasksView
      tasks={tasks}
      projects={projects}
      milestones={milestones.filter((m) => !m.done)}
      scope={one(sp.scope) === "projects" ? "projects" : "daily"}
      today={todayIn(settings.timezone)}
      tz={settings.timezone}
      view={one(sp.view) === "list" ? "list" : "board"}
      project={projects.some((p) => p.id === project) ? project! : null}
    />
  );
}
