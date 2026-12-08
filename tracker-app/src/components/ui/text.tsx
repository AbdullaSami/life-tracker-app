import { Text as RNText, type TextProps } from 'react-native';
import { textStyles, useTheme, type TextVariant } from '@/theme';

export type TextTone = 'ink' | 'muted' | 'nile' | 'brass' | 'coral' | 'lapis' | 'onNile';

const toneColor = { ink: 'ink', muted: 'inkMuted', nile: 'nile', brass: 'brass', coral: 'coral', lapis: 'lapis', onNile: 'onNile' } as const;

/** Text in the Life type scale. Scales with Dynamic Type; the display figure is capped so it still fits. */
export function Text({ variant = 'body', tone = 'ink', style, ...rest }: TextProps & { variant?: TextVariant; tone?: TextTone }) {
  const { colors } = useTheme();
  return (
    <RNText
      maxFontSizeMultiplier={variant === 'display' ? 1.3 : variant === 'screen' ? 1.6 : 2.2}
      style={[textStyles[variant], { color: colors[toneColor[tone]] }, style]}
      {...rest}
    />
  );
}
