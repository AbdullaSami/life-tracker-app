import type { ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { PressableLink } from './pressable-link';
import type { Href } from 'expo-router';
import type { Direction } from '@life/domain';
import { formatMoney } from '@life/domain';
import { makeStyles, radius, useTheme } from '@/theme';
import { Text } from './text';
import { Amount } from './money';
import { LogoChip, initials, toneColors, type Tone } from './badge';

export function TransactionRow({
  merchant,
  meta,
  minor,
  currency = 'EGP',
  direction,
  logo,
  onPress,
}: {
  merchant: string;
  meta: string;
  minor: number;
  currency?: string;
  direction: Direction;
  logo?: { label?: string; tone?: Tone; src?: string | null };
  onPress?: () => void;
}) {
  const s = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${merchant}, ${formatMoney(minor, currency, { direction })}, ${meta}`}
      style={({ pressed }) => [s.row, { paddingVertical: 10 }, pressed && { opacity: 0.6 }]}
    >
      <LogoChip label={logo?.label ?? initials(merchant)} tone={logo?.tone ?? 'neutral'} src={logo?.src} />
      <View style={s.text}>
        <Text numberOfLines={1}>{merchant}</Text>
        <Text variant="label" tone="muted" numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <Amount minor={minor} currency={currency} direction={direction} />
    </Pressable>
  );
}

export function SubscriptionRow({
  name,
  meta,
  amount,
  badge,
  logo,
  onPress,
}: {
  name: string;
  meta: string;
  amount: string;
  badge?: ReactNode;
  logo?: { label?: string; tone?: Tone; src?: string | null };
  onPress?: () => void;
}) {
  const s = useStyles();
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.row, { paddingVertical: 10 }, pressed && { opacity: 0.6 }]}>
      <LogoChip label={logo?.label ?? initials(name)} tone={logo?.tone} src={logo?.src} square />
      <View style={s.text}>
        <Text numberOfLines={1}>{name}</Text>
        <Text variant="label" tone="muted" numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Text variant="bodyMedium">{amount}</Text>
        {badge}
      </View>
    </Pressable>
  );
}

export function MessageRow({
  href,
  name,
  time,
  subject,
  preview,
  unread,
}: {
  href: Href;
  name: string;
  time: string;
  subject: string;
  preview: string;
  unread?: boolean;
}) {
  const s = useStyles();
  return (
    <PressableLink
      href={href}
      accessibilityRole="link"
      accessibilityLabel={`${name}${unread ? ', unread' : ''}, ${time}. ${subject}. ${preview}`}
      style={({ pressed }) => [s.row, { alignItems: 'flex-start', paddingVertical: 12 }, pressed && { opacity: 0.6 }]}
    >
        <LogoChip label={initials(name)} tone={unread ? 'nile' : 'neutral'} />
        <View style={s.text}>
          <View style={s.between}>
            <Text variant={unread ? 'bodyMedium' : 'body'} numberOfLines={1} style={{ flexShrink: 1 }}>
              {name}
            </Text>
            <Text variant="label" tone={unread ? 'nile' : 'muted'}>
              {time}
            </Text>
          </View>
          <Text variant="figure" numberOfLines={1}>
            {subject}
          </Text>
          <Text variant="label" tone="muted" numberOfLines={2}>
            {preview}
          </Text>
        </View>
    </PressableLink>
  );
}

export function TaskRow({
  title,
  meta,
  done,
  overdue,
  onToggle,
  onPress,
  phone,
  phoneLabel,
}: {
  title: string;
  meta?: string;
  done?: boolean;
  overdue?: boolean;
  onToggle?: (done: boolean) => void;
  onPress?: () => void;
  /** A "Call" button that dials this number */
  phone?: string | null;
  phoneLabel?: string | null;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[s.row, { alignItems: 'flex-start', paddingVertical: 10 }]}>
      <Pressable
        onPress={() => onToggle?.(!done)}
        hitSlop={10}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: !!done }}
        accessibilityLabel={`${done ? 'Mark not done' : 'Complete'}: ${title}`}
        style={({ pressed }) => [s.check, done && { backgroundColor: colors.nile, borderColor: colors.nile }, pressed && { opacity: 0.6 }]}
      >
        {done ? <View style={[s.tick, { borderColor: colors.onNile }]} /> : null}
      </Pressable>
      <Pressable style={s.text} onPress={onPress} disabled={!onPress}>
        <Text tone={done ? 'muted' : 'ink'} style={done ? { textDecorationLine: 'line-through' } : undefined}>
          {title}
        </Text>
        {meta ? (
          <Text variant="label" tone={overdue && !done ? 'coral' : 'muted'}>
            {meta}
          </Text>
        ) : null}
      </Pressable>
      {phone && !done ? (
        <Pressable
          onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`)}
          accessibilityRole="button"
          accessibilityLabel={`${phoneLabel || 'Call'}: ${phone}`}
          style={({ pressed }) => [s.call, { backgroundColor: colors.nile }, pressed && { opacity: 0.7 }]}
        >
          <Text variant="label" style={{ color: colors.onNile }}>
            {phoneLabel || 'Call'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Attention row. Only show it when there is something to act on. */
export function Banner({
  tone = 'brass',
  title,
  sub,
  action,
  href,
}: {
  tone?: 'brass' | 'coral' | 'nile';
  title: string;
  sub?: string;
  action?: string;
  href?: Href;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const t = toneColors(colors, tone);
  const label = [title, sub, action].filter(Boolean).join(', ');
  const style = ({ pressed }: { pressed: boolean }) => [s.banner, { backgroundColor: t.bg }, pressed && { opacity: 0.7 }];
  const inner = (
    <>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyMedium">{title}</Text>
        {sub ? (
          <Text variant="label" tone="muted">
            {sub}
          </Text>
        ) : null}
      </View>
      {action ? (
        <Text variant="bodyMedium" style={{ color: t.fg }}>
          {action}
        </Text>
      ) : null}
    </>
  );
  return href ? (
    <PressableLink href={href} accessibilityRole="link" accessibilityLabel={label} style={style}>
      {inner}
    </PressableLink>
  ) : (
    <Pressable disabled accessibilityLabel={label} style={style}>
      {inner}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  call: { alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    marginTop: 1,
    borderWidth: 1.5,
    borderColor: c.inkMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: { width: 10, height: 6, borderLeftWidth: 2, borderBottomWidth: 2, transform: [{ rotate: '-45deg' }, { translateY: -1 }] },
  banner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: radius.md },
}));
