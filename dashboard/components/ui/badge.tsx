import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export type Tone = "neutral" | "nile" | "brass" | "coral" | "lapis";

export function Badge({ tone = "neutral", children, srSuffix }: { tone?: Tone; children: ReactNode; srSuffix?: string }) {
  return (
    <span className={cx("badge", tone !== "neutral" && `badge--${tone}`)}>
      {children}
      {srSuffix && <span className="visually-hidden"> {srSuffix}</span>}
    </span>
  );
}

export function Dot({ tone = "nile" }: { tone?: Exclude<Tone, "neutral"> }) {
  return <span className={cx("dot", tone !== "nile" && `dot--${tone}`)} aria-hidden="true" />;
}

/** Row in a "Today" list: coloured dot, title, detail. */
export function TodayItem({ tone, title, detail }: { tone?: Exclude<Tone, "neutral">; title: ReactNode; detail?: ReactNode }) {
  return (
    <div className="today-item">
      <Dot tone={tone} />
      <div className="stack stack-2">
        <span className="t-body">{title}</span>
        {detail && <span className="t-label muted">{detail}</span>}
      </div>
    </div>
  );
}

/** Round chip with initials or a logo image (banks, subscriptions, people). */
export function LogoChip({
  label,
  tone = "lapis",
  src,
  square,
  large,
}: {
  label: string;
  tone?: Tone | "lapis";
  src?: string | null;
  square?: boolean;
  large?: boolean;
}) {
  return (
    <span
      className={cx(
        "logo-chip",
        tone !== "lapis" && `logo-chip--${tone}`,
        square && "logo-chip--square",
        large && "logo-chip--lg",
      )}
      aria-hidden="true"
      style={src ? { backgroundImage: `url(${src})`, backgroundSize: "cover", color: "transparent" } : undefined}
    >
      {label}
    </span>
  );
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
