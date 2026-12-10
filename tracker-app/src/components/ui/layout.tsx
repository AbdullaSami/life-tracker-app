import type { ReactNode } from 'react';
import { Pressable, ScrollView, View, type ScrollViewProps, type ViewStyle } from 'react-native';
import { PressableLink } from './pressable-link';
import type { Href } from 'expo-router';
import { makeStyles, radius, screenPadding } from '@/theme';
import { Text } from './text';
import { Icon, type IconName } from './icon';

/** Scrolling screen with the handoff paddings (8 / 24 / 120) and 24 between sections. */
export function Screen({ children, ...rest }: ScrollViewProps & { children: ReactNode }) {
  const s = useStyles();
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic" {...rest}>
      {children}
    </ScrollView>
  );
}

/** Large title header for tab roots: kicker + title, optional right control. */
export function ScreenHeader({ kicker, title, right }: { kicker?: string; title: string; right?: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.rowBetween}>
      <View style={{ gap: 2, flex: 1 }}>
        {kicker ? <Text variant="label" tone="muted">{kicker}</Text> : null}
        <Text variant="screen" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

/** `right`: an extra control next to the action link (e.g. a show/hide toggle). */
export function Section({ title, action, right, children }: { title: string; action?: { label: string; href: Href }; right?: ReactNode; children: ReactNode }) {
  const s = useStyles();
  return (
    <View style={{ gap: 12 }}>
      <View style={s.sectionHeader}>
        <Text variant="section" accessibilityRole="header">
          {title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          {right}
          {action ? (
            <PressableLink href={action.href} hitSlop={8} style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <Text variant="bodyMedium" tone="nile">
                {action.label}
              </Text>
            </PressableLink>
          ) : null}
        </View>
      </View>
      {children}
    </View>
  );
}

/** White surface. `list` = rows separated by lines (pass rows as children). */
export function Panel({ children, list, style }: { children: ReactNode; list?: boolean; style?: ViewStyle }) {
  const s = useStyles();
  if (!list) return <View style={[s.panel, style]}>{children}</View>;
  const items = (Array.isArray(children) ? children : [children]).flat().filter(Boolean);
  return (
    <View style={[s.panel, s.panelList, style]}>
      {items.map((child, i) => (
        <View key={i} style={i > 0 ? s.divider : undefined}>
          {child}
        </View>
      ))}
    </View>
  );
}

export function Row({ children, between, gap = 12, style }: { children: ReactNode; between?: boolean; gap?: number; style?: ViewStyle }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, between && { justifyContent: 'space-between' }, style]}>
      {children}
    </View>
  );
}

export function Stack({ children, gap = 8, style }: { children: ReactNode; gap?: number; style?: ViewStyle }) {
  return <View style={[{ gap }, style]}>{children}</View>;
}

export function Stats({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 8 }}>{children}</View>;
}

export function StatTile({ label, value, unit }: { label: string; value: string; unit?: string }) {
  const s = useStyles();
  return (
    <View style={s.stat} accessible accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}`}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Text variant="section">{value}</Text>
      {unit ? (
        <Text variant="caption" tone="muted">
          {unit}
        </Text>
      ) : null}
    </View>
  );
}

/** Settings / More row: icon, label, value, chevron. Pressable when it has href or onPress. */
export function ListRow({
  icon,
  label,
  value,
  href,
  onPress,
  right,
}: {
  icon?: IconName;
  label: string;
  value?: ReactNode;
  href?: Href;
  onPress?: () => void;
  right?: ReactNode;
}) {
  const s = useStyles();
  const navigable = !!href || !!onPress;
  const children = (
    <>
      {icon ? <Icon name={icon} size={18} color="inkMuted" /> : null}
      <Text style={{ flex: 1 }}>{label}</Text>
      {typeof value === 'string' ? (
        <Text variant="label" tone="muted">
          {value}
        </Text>
      ) : (
        value
      )}
      {right}
      {navigable ? <Icon name="chevron-right" size={18} color="inkMuted" /> : null}
    </>
  );
  return href ? (
    <PressableLink href={href} onPress={onPress} accessibilityRole="link" style={({ pressed }) => [s.listRow, pressed && { opacity: 0.6 }]}>
      {children}
    </PressableLink>
  ) : (
    <Pressable onPress={onPress} disabled={!navigable} accessibilityRole={navigable ? 'button' : undefined} style={({ pressed }) => [s.listRow, pressed && { opacity: 0.6 }]}>
      {children}
    </Pressable>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <View style={{ paddingVertical: 24, paddingHorizontal: 16, alignItems: 'center' }}>
      <Text variant="label" tone="muted" style={{ textAlign: 'center' }}>
        {children}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: {
    paddingTop: screenPadding.top,
    paddingHorizontal: screenPadding.horizontal,
    paddingBottom: screenPadding.bottom,
    gap: 24,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  panel: { backgroundColor: c.surface, borderRadius: radius.md, padding: 16, gap: 16 },
  panelList: { paddingVertical: 6, gap: 0 },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
  stat: { flex: 1, backgroundColor: c.surface, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
}));
