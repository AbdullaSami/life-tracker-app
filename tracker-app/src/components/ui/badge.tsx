import type { ReactNode } from 'react';
import { Image, View } from 'react-native';
import { radius, useTheme, type ColorScheme } from '@/theme';
import { Text } from './text';

export type Tone = 'neutral' | 'nile' | 'brass' | 'coral' | 'lapis';

/** Foreground and tint for each tone. */
export function toneColors(c: ColorScheme, tone: Tone): { fg: string; bg: string } {
  switch (tone) {
    case 'nile':
      return { fg: c.nile, bg: c.nileTint };
    case 'brass':
      return { fg: c.brass, bg: c.brassTint };
    case 'coral':
      return { fg: c.coral, bg: c.coralTint };
    case 'lapis':
      return { fg: c.lapis, bg: c.lapisTint };
    default:
      return { fg: c.inkMuted, bg: c.futureDay };
  }
}

export function Badge({ tone = 'neutral', children, accessibilityLabel }: { tone?: Tone; children: ReactNode; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  const t = toneColors(colors, tone);
  return (
    <View
      style={{ backgroundColor: t.bg, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' }}
      accessibilityLabel={accessibilityLabel}
    >
      <Text variant="figure" style={{ color: t.fg }} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

export function Dot({ tone = 'nile' }: { tone?: Exclude<Tone, 'neutral'> }) {
  const { colors } = useTheme();
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: toneColors(colors, tone).fg }} />;
}

/** Row in a "Today" list. */
export function TodayItem({ tone, title, detail }: { tone?: Exclude<Tone, 'neutral'>; title: string; detail?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} accessible accessibilityLabel={[title, detail].filter(Boolean).join(', ')}>
      <Dot tone={tone} />
      <View style={{ gap: 2, flex: 1 }}>
        <Text>{title}</Text>
        {detail ? (
          <Text variant="label" tone="muted">
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Round chip with initials or a logo (banks, subscriptions, people). */
export function LogoChip({ label, tone = 'lapis', src, square, large }: { label: string; tone?: Tone; src?: string | null; square?: boolean; large?: boolean }) {
  const { colors } = useTheme();
  const t = toneColors(colors, tone);
  const size = large ? 48 : 36;
  const style = { width: size, height: size, borderRadius: square ? 10 : size / 2, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' } as const;
  return (
    <View style={style} accessible={false} importantForAccessibility="no-hide-descendants">
      {src ? (
        <Image source={{ uri: src }} style={{ width: size, height: size }} />
      ) : (
        <Text variant={large ? 'figure' : 'caption'} style={{ color: t.fg, fontFamily: 'IBMPlexSans_500Medium' }}>
          {label}
        </Text>
      )}
    </View>
  );
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
