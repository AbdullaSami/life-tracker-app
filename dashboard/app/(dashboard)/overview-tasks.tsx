"use client";

import { useOptimistic, useTransition } from "react";
import type { DashboardTask } from "@life/domain";
import { Empty, TaskRow } from "@/components/ui";
import { setTaskDoneAction } from "./actions";

/** Tasks due today, daily ones first and project ones under their own heading: tick to complete (optimistic; rolls back if saving fails). */
export function OverviewTasks({ tasks }: { tasks: DashboardTask[] }) {
  const [optimistic, setOptimistic] = useOptimistic(tasks, (list, { id, done }: { id: string; done: boolean }) => list.map((t) => (t.id === id ? { ...t, done } : t)));
  const [, start] = useTransition();
  if (tasks.length === 0) return <Empty>Nothing due today.</Empty>;
  const groups = [
    { title: "Daily", items: optimistic.filter((t) => !t.isProject) },
    { title: "Projects", items: optimistic.filter((t) => t.isProject) },
  ].filter((g) => g.items.length);
  return (
    <>
      {groups.map((g) => (
        <div key={g.title}>
          {groups.length > 1 && <div className="t-label muted" style={{ padding: "8px 16px 0" }}>{g.title}</div>}
          {g.items.map((t) => (
            <TaskRow
              key={t.id}
              title={t.title}
              meta={t.meta}
              done={t.done}
              overdue={t.overdue}
              phone={t.ctaPhone}
              phoneLabel={t.ctaLabel}
              onToggle={(done) =>
                start(async () => {
                  setOptimistic({ id: t.id, done });
                  await setTaskDoneAction(t.id, done);
                })
              }
            />
          ))}
        </div>
      ))}
    </>
  );
}
