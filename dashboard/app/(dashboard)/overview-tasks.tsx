"use client";

import { useOptimistic, useTransition } from "react";
import type { DashboardTask } from "@life/domain";
import { Empty, TaskRow } from "@/components/ui";
import { setTaskDoneAction } from "./actions";

/** Tasks due today: tick to complete (optimistic; rolls back if saving fails). */
export function OverviewTasks({ tasks }: { tasks: DashboardTask[] }) {
  const [optimistic, setOptimistic] = useOptimistic(tasks, (list, { id, done }: { id: string; done: boolean }) => list.map((t) => (t.id === id ? { ...t, done } : t)));
  const [, start] = useTransition();
  if (tasks.length === 0) return <Empty>Nothing due today.</Empty>;
  return (
    <>
      {optimistic.map((t) => (
        <TaskRow
          key={t.id}
          title={t.title}
          meta={t.meta}
          done={t.done}
          overdue={t.overdue}
          onToggle={(done) =>
            start(async () => {
              setOptimistic({ id: t.id, done });
              await setTaskDoneAction(t.id, done);
            })
          }
        />
      ))}
    </>
  );
}
