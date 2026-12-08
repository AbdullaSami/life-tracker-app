import type { ReactNode } from "react";
import { BUDGET_WARNING_SHARE, formatDayMonth, formatMoney, type Direction, type StripDay } from "@life/domain";
import { cx } from "@/lib/cx";

/** Signed amount: money in "+" in nile, money out "−" in ink, transfers muted with no sign. */
export function Amount({ minor, currency = "EGP", direction }: { minor: number; currency?: string; direction: Direction }) {
  return (
    <span className={cx("amount", direction === "in" && "amount--in", direction === "transfer" && "muted")}>
      {formatMoney(minor, currency, { direction })}
    </span>
  );
}

/** Thin bar; `share` 0..100. Budgets at 80% or more turn coral (pass budget). */
export function ProgressBar({
  share,
  tone = "nile",
  label,
  budget,
}: {
  share: number;
  tone?: "nile" | "lapis" | "brass" | "coral";
  label?: string;
  budget?: boolean;
}) {
  const value = Math.max(0, Math.min(100, Math.round(share)));
  const t = budget && value >= BUDGET_WARNING_SHARE ? "coral" : tone;
  return (
    <div
      className={cx("bar", t !== "nile" && `bar--${t}`)}
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="bar__fill" style={{ ["--share" as string]: `${value}%` }} />
    </div>
  );
}

export function CategoryRow({ name, amount, share, budget }: { name: string; amount: ReactNode; share: number; budget?: boolean }) {
  return (
    <div className="category-row">
      <div className="category-row__top">
        <span className="category-row__name">{name}</span>
        <span className="category-row__amount">{amount}</span>
      </div>
      <ProgressBar share={share} label={name} budget={budget} />
    </div>
  );
}

/** One bar per day: under = nile, over = coral, today = brass outline. */
export function MonthStrip({ days }: { days: Pick<StripDay, "date" | "state">[] }) {
  const under = days.filter((d) => d.state === "under").length;
  const over = days.filter((d) => d.state === "over");
  const month = days[0] ? new Date(`${days[0].date}T00:00:00Z`).toLocaleString("en-GB", { month: "long", timeZone: "UTC" }) : "";
  const stateLabel = { under: "under allowance", over: "over allowance", today: "today", future: "" } as const;
  return (
    <div className="month-strip" role="img" aria-label={`${month} so far: under allowance on ${under} days, over on ${over.length} days`}>
      {days.map((d) => (
        <span
          key={d.date}
          className={cx("day", d.state !== "future" && `day--${d.state}`)}
          title={[formatDayMonth(d.date), stateLabel[d.state]].filter(Boolean).join(", ")}
        />
      ))}
    </div>
  );
}

export function MonthStripLabels({ days }: { days: Pick<StripDay, "date" | "state">[] }) {
  const under = days.filter((d) => d.state === "under").length;
  const over = days.filter((d) => d.state === "over").map((d) => formatDayMonth(d.date));
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return null;
  const summary =
    under + over.length === 0
      ? "First day of the month"
      : `Under on ${under} days, over on ${over.length}` + (over.length && over.length <= 3 ? `: ${joinAnd(over)}` : "");
  return (
    <div className="month-strip__labels">
      <span>{formatDayMonth(first.date)}</span>
      <span>{summary}</span>
      <span>{formatDayMonth(last.date)}</span>
    </div>
  );
}

function joinAnd(items: string[]): string {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "Safe to spend today" figure with its note. */
export function Allowance({
  amountMajor,
  currency = "EGP",
  note,
  children,
}: {
  amountMajor: number;
  currency?: string;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="allowance">
      <span className="allowance__label" id="allowance-label">
        Safe to spend today
      </span>
      <div className="allowance__figure">
        <span className="allowance__amount">{amountMajor.toLocaleString("en-US")}</span>
        <span className="allowance__currency">{currency}</span>
      </div>
      {note && <p className="allowance__note">{note}</p>}
      {children}
    </div>
  );
}

/** Wide allowance panel for the dashboard Overview: figure left, month strip right. */
export function AllowanceBand(props: { amountMajor: number; currency?: string; note?: ReactNode; days: Pick<StripDay, "date" | "state">[] }) {
  return (
    <section className="allowance-band" aria-labelledby="allowance-label">
      <Allowance amountMajor={props.amountMajor} currency={props.currency} note={props.note} />
      <div className="stack stack-8">
        <MonthStrip days={props.days} />
        <MonthStripLabels days={props.days} />
      </div>
    </section>
  );
}
