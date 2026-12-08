import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link from "next/link";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "./icon";

type Variant = "default" | "primary" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "md" | "sm";
  block?: boolean;
  icon?: IconName;
  href?: string;
  children: ReactNode;
}

export function Button({ variant = "default", size = "md", block, icon, href, className, children, type = "button", ...rest }: ButtonProps) {
  const classes = cx(
    "btn",
    variant !== "default" && `btn--${variant}`,
    size === "sm" && "btn--sm",
    block && "btn--block",
    className,
  );
  const inner = (
    <>
      {icon && <Icon name={icon} size="sm" />}
      {children}
    </>
  );
  if (href) {
    return (
      <Link className={classes} href={href}>
        {inner}
      </Link>
    );
  }
  return (
    <button type={type} className={classes} {...rest}>
      {inner}
    </button>
  );
}
