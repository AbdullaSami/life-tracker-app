import type { ReactNode } from "react";
import { monthDays, weekday, type IsoDate } from "@life/domain";
import { cx } from "@/lib/cx";

export type CalendarDayState = "worked" | "leave" | "holiday" | "off" | "due" | "paid";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Month grid starting on Sunday (work days, bills). */
export function CalendarMonth({
  month,
  today,
  states = {},
  large,
  renderDay,
  titles = {},
  label,
  onPickDay,
}: {
  /** Any date in the month */
  month: IsoDate;
  today?: IsoDate;
  states?: Record<IsoDate, CalendarDayState>;
  large?: boolean;
  /** Extra content inside a day cell (large calendar) */
  renderDay?: (date: IsoDate) => ReactNode;
  /** What happens that day, read out and shown on hover: "Netflix due" */
  titles?: Record<IsoDate, string>;
  label: string;
  /** Makes each day a button (work days: pick worked, off, leave or holiday) */
  onPickDay?: (date: IsoDate) => void;
}) {
  const days = monthDays(month);
  const lead = weekday(days[0]!);
  return (
    <div className={cx("cal", large && "cal--lg")} role="group" aria-label={label}>
      {DOW.map((d) => (
        <span key={d} className="cal__dow" aria-hidden="true">
          {d}
        </span>
      ))}
      {Array.from({ length: lead }, (_, i) => (
        <span key={`e${i}`} className="cal__day cal__day--empty" aria-hidden="true" />
      ))}
      {days.map((date) => {
        const state = states[date];
        const className = cx("cal__day", state && `cal__day--${state}`, date === today && "cal__day--today", onPickDay && "cal__day--button");
        const aria = `${Number(date.slice(8))}${titles[date] ? `, ${titles[date]}` : state ? `, ${state}` : ""}${date === today ? ", today" : ""}`;
        const content = (
          <>
            {Number(date.slice(8))}
            {renderDay?.(date)}
          </>
        );
        return onPickDay ? (
          <button key={date} type="button" className={className} aria-label={aria} title={titles[date]} onClick={() => onPickDay(date)}>
            {content}
          </button>
        ) : (
          <span key={date} className={className} aria-label={aria} title={titles[date]}>
            {content}
          </span>
        );
      })}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label}>
          <i style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
