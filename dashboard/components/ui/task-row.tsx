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
  phone,
  phoneLabel,
  handle,
}: {
  title: string;
  meta?: ReactNode;
  done?: boolean;
  overdue?: boolean;
  onToggle?: (done: boolean) => void;
  /** Click on the title opens the task (edit drawer) */
  onOpen?: () => void;
  badge?: ReactNode;
  /** A "Call" button that dials this number */
  phone?: string | null;
  phoneLabel?: string | null;
  /** A drag handle (SortHandle) before the tick, when the list can be reordered */
  handle?: ReactNode;
}) {
  return (
    <div className={cx("task-row", done && "task-row--done", overdue && !done && "task-row--overdue")}>
      {handle}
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
      {phone && !done && <CallButton phone={phone} label={phoneLabel} />}
    </div>
  );
}

/** Dials the number: opens the phone on a phone, FaceTime or the default calling app on a computer. */
export function CallButton({ phone, label }: { phone: string; label?: string | null }) {
  return (
    <a className="btn btn--primary btn--sm task-row__call" href={`tel:${phone.replace(/[^\d+]/g, "")}`} aria-label={`${label || "Call"}: ${phone}`}>
      {label || "Call"}
    </a>
  );
}
