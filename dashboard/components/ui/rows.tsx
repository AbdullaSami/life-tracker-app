import type { ReactNode } from "react";
import Link from "next/link";
import type { Direction } from "@life/domain";
import { cx } from "@/lib/cx";
import { Amount } from "./money";
import { LogoChip, initials, type Tone } from "./badge";

export function TransactionRow({
  merchant,
  meta,
  minor,
  currency,
  direction,
  logo,
}: {
  merchant: string;
  meta: ReactNode;
  minor: number;
  currency?: string;
  direction: Direction;
  logo?: { label?: string; tone?: Tone; src?: string | null };
}) {
  return (
    <div className="transaction-row">
      <LogoChip label={logo?.label ?? initials(merchant)} tone={logo?.tone ?? "neutral"} src={logo?.src} />
      <div className="transaction-row__text">
        <span className="transaction-row__merchant truncate">{merchant}</span>
        <span className="transaction-row__meta truncate">{meta}</span>
      </div>
      <Amount minor={minor} currency={currency} direction={direction} />
    </div>
  );
}

export function SubscriptionRow({
  name,
  meta,
  amount,
  badge,
  logo,
}: {
  name: string;
  meta: ReactNode;
  amount: ReactNode;
  badge?: ReactNode;
  logo?: { label?: string; tone?: Tone; src?: string | null };
}) {
  return (
    <div className="sub-row">
      <LogoChip label={logo?.label ?? initials(name)} tone={logo?.tone} src={logo?.src} square />
      <div className="sub-row__text">
        <span className="sub-row__name truncate">{name}</span>
        <span className="sub-row__meta truncate">{meta}</span>
      </div>
      <div className="sub-row__right">
        <span className="t-body-m">{amount}</span>
        {badge}
      </div>
    </div>
  );
}

export function MessageRow({
  href,
  name,
  time,
  subject,
  preview,
  unread,
  selected,
}: {
  href: string;
  name: string;
  time: string;
  subject: string;
  preview: string;
  unread?: boolean;
  selected?: boolean;
}) {
  return (
    <Link
      className={cx("message-row", unread && "message-row--new", selected && "message-row--selected")}
      href={href}
      aria-current={selected ? "true" : undefined}
    >
      <LogoChip label={initials(name)} tone={unread ? "nile" : "neutral"} />
      <div className="message-row__text">
        <div className="row-between">
          <span className="message-row__name">
            {name}
            {unread && <span className="visually-hidden">, unread</span>}
          </span>
          <span className="message-row__time">{time}</span>
        </div>
        <span className="message-row__subject truncate">{subject}</span>
        <span className="message-row__preview clamp-2">{preview}</span>
      </div>
    </Link>
  );
}

/** Attention row (bank messages to check, budget alerts). */
export function Banner({
  tone = "brass",
  title,
  sub,
  action,
  href,
}: {
  tone?: "brass" | "coral" | "nile";
  title: ReactNode;
  sub?: ReactNode;
  action?: string;
  href?: string;
}) {
  const className = cx("banner", tone !== "brass" && `banner--${tone}`);
  const content = (
    <>
      <div className="stack stack-2">
        <span className="banner__title">{title}</span>
        {sub && <span className="banner__sub">{sub}</span>}
      </div>
      {action && <span className="banner__action">{action}</span>}
    </>
  );
  return href ? (
    <Link className={className} href={href}>
      {content}
    </Link>
  ) : (
    <div className={className} role="status">
      {content}
    </div>
  );
}
