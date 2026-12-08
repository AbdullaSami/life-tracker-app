import type { ComponentProps, ReactNode } from 'react';
import { Pressable, Switch as RNSwitch, TextInput, View, type TextInputProps } from 'react-native';
import { makeStyles, radius, textStyles, useTheme } from '@/theme';
import { Text } from './text';
import { Icon, type IconName } from './icon';

type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger';

export function Button({
  children,
  onPress,
  variant = 'default',
  size = 'md',
  block,
  icon,
  disabled,
  accessibilityLabel,
}: {
  children: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  block?: boolean;
  icon?: IconName;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const fg = variant === 'primary' ? 'onNile' : variant === 'ghost' ? 'nile' : variant === 'danger' ? 'coral' : 'ink';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        s.btn,
        variant === 'primary' && { backgroundColor: colors.nile, borderWidth: 0 },
        variant === 'ghost' && { backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 8 },
        size === 'sm' && { paddingVertical: 6, paddingHorizontal: 12 },
        block && { alignSelf: 'stretch', paddingVertical: 14, borderRadius: radius.md },
        (pressed || disabled) && { opacity: disabled ? 0.5 : 0.7 },
      ]}
    >
      {icon ? <Icon name={icon} size={18} color={fg} /> : null}
      <Text variant={size === 'sm' ? 'figure' : 'bodyMedium'} tone={fg}>
        {children}
      </Text>
    </Pressable>
  );
}

/** Expense / Income / Transfer, Month / Year ... */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const s = useStyles();
  return (
    <View style={s.segmented} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={[s.segment, active && s.segmentActive]}
          >
            <Text variant="figure" tone={active ? 'ink' : 'muted'}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T[];
  onChange: (value: T[]) => void;
  label: string;
}) {
  const s = useStyles();
  return (
    <View style={s.chips} accessibilityLabel={label}>
      {options.map((o) => {
        const active = value.includes(o.value);
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(active ? value.filter((v) => v !== o.value) : [...value, o.value])}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [s.chip, active && s.chipActive, pressed && { opacity: 0.7 }]}
          >
            <Text variant="figure" tone={active ? 'nile' : 'ink'}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Native iOS switch in nile. */
export function Switch({ value, onValueChange, label }: { value: boolean; onValueChange: (v: boolean) => void; label: string }) {
  const { colors } = useTheme();
  return (
    <RNSwitch
      value={value}
      onValueChange={onValueChange}
      accessibilityLabel={label}
      trackColor={{ true: colors.nile, false: colors.line }}
      thumbColor="#FFFFFF"
      ios_backgroundColor={colors.line}
    />
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="figure" tone="muted">
        {label}
      </Text>
      {children}
    </View>
  );
}

export function Input({ style, multiline, ref, ...rest }: TextInputProps & { multiline?: boolean; ref?: ComponentProps<typeof TextInput>['ref'] }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={colors.inkMuted}
      multiline={multiline}
      style={[s.input, multiline && s.textarea, style]}
      {...rest}
    />
  );
}

const useStyles = makeStyles((c) => ({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: radius.sm,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
  },
  segmented: { flexDirection: 'row', padding: 3, gap: 2, backgroundColor: c.futureDay, borderRadius: 10 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 7, paddingHorizontal: 10, borderRadius: 8 },
  segmentActive: {
    backgroundColor: c.surface,
    shadowColor: '#1F2A27',
    shadowOpacity: 0.08,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line },
  chipActive: { backgroundColor: c.nileTint, borderColor: c.nile },
  input: {
    ...textStyles.body,
    color: c.ink,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  textarea: { minHeight: 96, textAlignVertical: 'top', fontFamily: 'Menlo', fontSize: 13, lineHeight: 18 },
}));
