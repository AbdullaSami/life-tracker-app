/**
 * Design tokens for the Life app. Single source for both platforms.
 * Names match the Figma variables ("Life tokens" collection) and life-app-ui/shared/tokens.css:
 *   color/nile -> colors.light.nile -> --color-nile
 *
 * The web CSS variables are generated from this file: run `npm run tokens` at the repo root.
 */

export const lightColors = {
  bg: "#F4F6F4",
  surface: "#FFFFFF",
  ink: "#1F2A27",
  inkMuted: "#5E6B67",
  line: "#DFE5E2",
  /** Primary, money in, under budget */
  nile: "#0E6B5C",
  nileTint: "#E1EFEA",
  /** Savings, warnings, review needed, due soon */
  brass: "#A8691A",
  brassTint: "#F6EBDA",
  /** Over budget, overdue, price went up */
  coral: "#B93C2A",
  coralTint: "#F8E3DF",
  /** Learning */
  lapis: "#2F5DA8",
  lapisTint: "#E3EAF6",
  /** Empty track, days still to come */
  futureDay: "#E9EDEB",
  onNile: "#FFFFFF",
} as const;

export type ColorName = keyof typeof lightColors;
export type ColorScheme = Record<ColorName, string>;

export const darkColors: ColorScheme = {
  bg: "#111816",
  surface: "#1A2421",
  ink: "#E8EEEB",
  inkMuted: "#9AA8A3",
  line: "#2B3733",
  nile: "#3FB39C",
  nileTint: "#173A33",
  brass: "#D9A04E",
  brassTint: "#3A2E1C",
  coral: "#E07563",
  coralTint: "#40221D",
  lapis: "#7FA3E3",
  lapisTint: "#1F2B40",
  futureDay: "#26312E",
  onNile: "#0B1412",
};

export const colors = { light: lightColors as ColorScheme, dark: darkColors };

export const space = {
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
  40: 40,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 20,
  pill: 999,
} as const;

export const fontFamily = "IBM Plex Sans";

export type FontWeight = 400 | 500 | 600;

export interface TextStyleToken {
  weight: FontWeight;
  size: number;
  lineHeight: number;
  letterSpacing?: number;
}

/** Type scale: display 56, screen title 28, section 17, body 15, label 13, caption 11. */
export const text = {
  display: { weight: 600, size: 56, lineHeight: 60, letterSpacing: -1.5 },
  screen: { weight: 600, size: 28, lineHeight: 34, letterSpacing: -0.4 },
  section: { weight: 600, size: 17, lineHeight: 22 },
  body: { weight: 400, size: 15, lineHeight: 22 },
  bodyMedium: { weight: 500, size: 15, lineHeight: 22 },
  label: { weight: 400, size: 13, lineHeight: 18 },
  figure: { weight: 500, size: 13, lineHeight: 18 },
  caption: { weight: 400, size: 11, lineHeight: 14, letterSpacing: 0.1 },
} as const satisfies Record<string, TextStyleToken>;

export type TextVariant = keyof typeof text;

/** Kebab-case CSS variable name for a colour token: inkMuted -> --color-ink-muted */
export function cssColorVar(name: ColorName): string {
  return `--color-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}
