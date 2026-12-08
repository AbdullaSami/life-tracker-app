import type { ReactNode } from "react";
import Link from "next/link";
import { cx } from "@/lib/cx";

/** White surface holding a section's content. `list` = rows divided by lines. */
export function Panel({ children, list, padded, className }: { children: ReactNode; list?: boolean; padded?: boolean; className?: string }) {
  return <div className={cx("panel", list && "panel--list", padded && "panel--padded", className)}>{children}</div>;
}

/** Heading + optional action link + content. */
export function Section({
  title,
  action,
  children,
  id,
}: {
  title: string;
  action?: { label: string; href: string };
  children: ReactNode;
  id?: string;
}) {
  const headingId = id ?? `s-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section className="section" aria-labelledby={headingId}>
      <div className="section-header">
        <h2 className="section-header__title" id={headingId}>
          {title}
        </h2>
        {action && (
          <Link className="section-header__action" href={action.href}>
            {action.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export function PageHeader({ kicker, title, actions }: { kicker?: string; title: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="stack stack-2">
        {kicker && <span className="page-header__kicker">{kicker}</span>}
        <h1 className="t-screen">{title}</h1>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Stats({ children }: { children: ReactNode }) {
  return <div className="stats">{children}</div>;
}

export function StatTile({ label, value, unit }: { label: string; value: ReactNode; unit?: string }) {
  return (
    <div className="stat">
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      {unit && <span className="stat__unit">{unit}</span>}
    </div>
  );
}

/** Settings-style row: label left, value or control right. */
export function ListRow({ label, sub, children }: { label: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="list-row">
      <div className="list-row__label stack stack-2">
        <span className="t-body">{label}</span>
        {sub && <span className="t-label muted">{sub}</span>}
      </div>
      {children}
    </div>
  );
}
