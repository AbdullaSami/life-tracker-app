/**
 * iOS theme: the same Life tokens as the web dashboard (packages/ui/src/tokens.ts),
 * turned into React Native styles. Fonts are loaded in app/_layout.tsx.
 */
import { useMemo } from 'react';
import { StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import { colors, radius, space, text, type ColorScheme, type TextVariant } from '@life/ui';

export { radius, space };
export type { ColorScheme, TextVariant };

/** expo-font family names for each weight of IBM Plex Sans. */
export const fontFamilies = {
  400: 'IBMPlexSans_400Regular',
  500: 'IBMPlexSans_500Medium',
  600: 'IBMPlexSans_600SemiBold',
} as const;

function toTextStyle(t: (typeof text)[TextVariant]): TextStyle {
  return {
    fontFamily: fontFamilies[t.weight],
    fontSize: t.size,
    lineHeight: t.lineHeight,
    letterSpacing: 'letterSpacing' in t ? t.letterSpacing : undefined,
    fontVariant: ['tabular-nums'],
  };
}

export const textStyles: Record<TextVariant, TextStyle> = {
  display: toTextStyle(text.display),
  screen: toTextStyle(text.screen),
  section: toTextStyle(text.section),
  body: toTextStyle(text.body),
  bodyMedium: toTextStyle(text.bodyMedium),
  label: toTextStyle(text.label),
  figure: toTextStyle(text.figure),
  caption: toTextStyle(text.caption),
};

export interface Theme {
  dark: boolean;
  colors: ColorScheme;
}

export function useTheme(): Theme {
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  return useMemo(() => ({ dark, colors: dark ? colors.dark : colors.light }), [dark]);
}

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * Themed StyleSheet: `const useStyles = makeStyles((c) => ({ ... }))`, then `const s = useStyles()`.
 * Styles are rebuilt only when light/dark changes.
 */
export function makeStyles<const T extends NamedStyles<T>>(factory: (c: ColorScheme, theme: Theme) => T) {
  return function useStyles(): T {
    const theme = useTheme();
    return useMemo(() => StyleSheet.create(factory(theme.colors, theme)) as T, [theme]);
  };
}

/** Screen padding from life-app-ui/shared/mobile.css (.screen). */
export const screenPadding = { top: 8, horizontal: 24, bottom: 120 } as const;
