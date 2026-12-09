import type { CSSProperties } from 'react';
import { fontFamilies, useTheme } from '@/theme';

type Props = {
  value: Date;
  mode?: 'date' | 'time' | 'datetime';
  onChange: (event: { type: 'set' }, date?: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  minuteInterval?: number;
  accessibilityLabel?: string;
  accentColor?: string;
  display?: string;
};

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function toInput(d: Date, mode: Props['mode']): string {
  if (mode === 'time') return localTime(d);
  if (mode === 'datetime') return `${localDate(d)}T${localTime(d)}`;
  return localDate(d);
}

/** "2026-12-09", "13:45" or "2026-12-09T13:45", read as local time. */
function fromInput(v: string, mode: Props['mode'], current: Date): Date | undefined {
  if (!v) return undefined;
  if (mode === 'time') {
    const [h, m] = v.split(':').map(Number);
    const d = new Date(current);
    d.setHours(h!, m!, 0, 0);
    return d;
  }
  const [day, time] = v.split('T');
  const [y, mo, da] = day!.split('-').map(Number);
  const [h, m] = mode === 'datetime' && time ? time.split(':').map(Number) : [0, 0];
  const d = new Date(y!, mo! - 1, da!, h!, m!, 0, 0);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** Web stand-in for the iOS compact date picker: the browser's own date/time input (the iOS wheel in Safari). */
export function DateTimePicker({ value, mode = 'date', onChange, minimumDate, maximumDate, minuteInterval, accessibilityLabel, accentColor }: Props) {
  const { colors } = useTheme();
  const style: CSSProperties = {
    fontFamily: fontFamilies[500],
    fontSize: 16,
    color: colors.ink,
    background: colors.bg,
    border: `1px solid ${colors.line}`,
    borderRadius: 8,
    padding: '6px 10px',
    accentColor: accentColor ?? colors.nile,
    colorScheme: 'light dark',
    minHeight: 36,
  };
  return (
    <input
      type={mode === 'datetime' ? 'datetime-local' : mode}
      aria-label={accessibilityLabel}
      value={toInput(value, mode)}
      min={minimumDate ? toInput(minimumDate, mode) : undefined}
      max={maximumDate ? toInput(maximumDate, mode) : undefined}
      step={minuteInterval && mode !== 'date' ? minuteInterval * 60 : undefined}
      onChange={(e) => {
        const d = fromInput(e.currentTarget.value, mode, value);
        if (d) onChange({ type: 'set' }, d);
      }}
      style={style}
    />
  );
}
