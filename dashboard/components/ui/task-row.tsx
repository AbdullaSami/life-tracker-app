"use client";

import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export function TaskRow({
  title,
  meta,
  done,
  overdue,
  onToggle,
  onOpen,
  badge,
}: {
  title: string;
  meta?: ReactNode;
  done?: boolean;
  overdue?: boolean;
  onToggle?: (done: boolean) => void;
  /** Click on the title opens the task (edit drawer) */
  onOpen?: () => void;
  badge?: ReactNode;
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
        {onOpen ? (
          <button type="button" className="task-row__title task-row__open" onClick={onOpen}>
            {title}
          </button>
        ) : (
          <span className="task-row__title">{title}</span>
        )}
        {meta && <span className="task-row__meta">{meta}</span>}
      </div>
      {badge}
    </div>
  );
}
