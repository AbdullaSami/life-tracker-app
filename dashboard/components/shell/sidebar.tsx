"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { Badge, Icon, LogoChip, initials, type IconName } from "@/components/ui";
import { cx } from "@/lib/cx";

type NavItem = { href: string; label: string; icon: IconName; count?: "review" | "messages" };

const main: NavItem[] = [
  { href: "/", label: "Overview", icon: "home" },
  { href: "/money", label: "Money", icon: "wallet" },
  { href: "/subscriptions", label: "Subscriptions", icon: "repeat" },
  { href: "/review-inbox", label: "Review inbox", icon: "inbox", count: "review" },
  { href: "/messages", label: "Messages", icon: "mail", count: "messages" },
  { href: "/tasks", label: "Projects and tasks", icon: "tasks" },
  { href: "/learning", label: "Learning", icon: "book" },
  { href: "/work", label: "Work days", icon: "calendar" },
  { href: "/reminders", label: "Reminders", icon: "bell" },
];

const setup: NavItem[] = [
  { href: "/settings/banks", label: "Banks and accounts", icon: "bank" },
  { href: "/settings/parser-rules", label: "Parser rules", icon: "message" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/" || href === "/settings") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

type Counts = Partial<Record<"review" | "messages", number>>;

/** Reads the URL and the signed-in user, so it renders inside <Suspense>; the fallback is <SidebarNav />. */
export function Sidebar({ counts }: { counts?: Counts }) {
  const pathname = usePathname();
  const { user } = useUser();
  return <SidebarNav pathname={pathname} counts={counts} user={user ?? null} />;
}

export function SidebarNav({
  pathname = "",
  counts = {},
  user = null,
}: {
  pathname?: string;
  counts?: Counts;
  user?: { fullName: string | null; firstName: string | null } | null;
}) {
  const name = user?.fullName ?? user?.firstName ?? "";
  const firstName = user?.firstName ?? "";

  const renderItem = (item: NavItem) => {
    const active = isActive(pathname, item.href);
    const count = item.count ? counts[item.count] : undefined;
    return (
      <Link key={item.href} className={cx("nav-item", active && "nav-item--active")} href={item.href} aria-current={active ? "page" : undefined}>
        <Icon name={item.icon} size={20} />
        <span className="nav-item__label">{item.label}</span>
        {!!count && (
          <Badge tone={item.count === "review" ? "brass" : "nile"} srSuffix="waiting">
            {count}
          </Badge>
        )}
      </Link>
    );
  };

  return (
    <nav className="sidebar" aria-label="Main">
      <div className="sidebar__brand">{firstName ? `${firstName}’s life app` : "Life app"}</div>
      {main.map(renderItem)}
      <div className="sidebar__group">Setup</div>
      {setup.map(renderItem)}
      {name && (
        <div className="sidebar__foot">
          <LogoChip label={initials(name)} tone="nile" />
          {name}
        </div>
      )}
    </nav>
  );
}
