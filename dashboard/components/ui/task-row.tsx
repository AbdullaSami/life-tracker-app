"use client";

import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export function TaskRow({
  title,
  meta,
  done,
  overdue,
  onToggle,
}: {
  title: string;
  meta?: ReactNode;
  done?: boolean;
  overdue?: boolean;
  onToggle?: (done: boolean) => void;
}) {
  return (
    <div className={cx("task-row", done && "task-row--done", overdue && !done && "task-row--overdue")}>
      <button
        type="button"
        className="check"
        aria-label={`${done ? "Mark not done" : "Complete"}: ${title}`}
        aria-pressed={!!done}
        onClick={() => onToggle?.(!done)}
      />
      <div className="task-row__text">
        <span className="task-row__title">{title}</span>
        {meta && <span className="task-row__meta">{meta}</span>}
      </div>
    </div>
  );
}
