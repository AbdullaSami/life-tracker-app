import type { ColorScheme } from '@/theme';
import { fontFamilies } from '@/theme';

/** Header style for the stacks inside tabs: back button in nile, no shadow. */
export function stackScreenOptions(colors: ColorScheme) {
  return {
    headerTintColor: colors.nile,
    headerStyle: { backgroundColor: colors.bg },
    headerShadowVisible: false,
    headerTitleStyle: { fontFamily: fontFamilies[600], color: colors.ink },
    headerBackButtonDisplayMode: 'minimal' as const,
    contentStyle: { backgroundColor: colors.bg },
  };
}
