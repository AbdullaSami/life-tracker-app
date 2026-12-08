/**
 * Money is always an integer number of minor units (piastres, cents) plus a currency code.
 * Display rules (life-app-ui README):
 *  - money in: "+" prefix, shown in nile
 *  - money out: real minus sign U+2212, shown in ink
 *  - transfers: no sign, muted
 */
import type { Direction } from "./enums";

export const MINUS = "−";

export const currencies = ["EGP", "USD", "EUR", "SAR", "AED", "GBP"] as const;
export type Currency = (typeof currencies)[number];
export const BASE_CURRENCY: Currency = "EGP";

/** Minor units per major unit. All supported currencies use 2 decimals. */
export function minorFactor(_currency: string): number {
  return 100;
}

export function toMinor(major: number, currency: string = BASE_CURRENCY): number {
  return Math.round(major * minorFactor(currency));
}

export function toMajor(minor: number, currency: string = BASE_CURRENCY): number {
  return minor / minorFactor(currency);
}

/** Parse user input like "1,250.50" or "٢٥٠" into minor units. Returns null when it is not a number. */
export function parseAmountToMinor(input: string, currency: string = BASE_CURRENCY): number | null {
  const western = input
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,\s]/g, "")
    .replace(/٫/g, ".");
  if (!/^\d+(\.\d{0,2})?$/.test(western)) return null;
  return toMinor(Number(western), currency);
}

export interface FormatMoneyOptions {
  /** Show the currency code after the number. Default true. */
  currency?: boolean;
  /** Show decimals: "auto" hides ".00". Default "auto". */
  decimals?: "auto" | "always" | "never";
  /** Prefix a sign based on direction. */
  direction?: Direction;
}

const formatters = new Map<string, Intl.NumberFormat>();
function numberFormat(digits: number): Intl.NumberFormat {
  const key = String(digits);
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    formatters.set(key, f);
  }
  return f;
}

/** formatMoney(156000, "EGP") -> "1,560 EGP"; with direction "out" -> "−1,560 EGP" */
export function formatMoney(minor: number, currency: string = BASE_CURRENCY, opts: FormatMoneyOptions = {}): string {
  const { currency: showCurrency = true, decimals = "auto", direction } = opts;
  const abs = Math.abs(minor);
  const hasFraction = abs % minorFactor(currency) !== 0;
  const digits = decimals === "always" || (decimals === "auto" && hasFraction) ? 2 : 0;
  const number = numberFormat(digits).format(toMajor(abs, currency));

  let sign = "";
  if (direction === "in") sign = "+";
  else if (direction === "out") sign = MINUS;
  else if (direction === undefined && minor < 0) sign = MINUS;

  return `${sign}${number}${showCurrency ? ` ${currency}` : ""}`;
}

/** Share of a total as a whole percentage, clamped to 0..100. */
export function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)));
}

/** A budget at 80% or more is shown in coral. */
export const BUDGET_WARNING_SHARE = 80;
