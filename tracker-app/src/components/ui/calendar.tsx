import { Pressable, View } from 'react-native';
import { monthDays, weekday, type IsoDate } from '@life/domain';
import { useTheme, type ColorScheme } from '@/theme';
import { Text } from './text';

export type CalendarDayState = 'worked' | 'leave' | 'holiday' | 'off' | 'due' | 'paid';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function stateColors(c: ColorScheme, state?: CalendarDayState): { bg?: string; fg: keyof ColorScheme } {
  switch (state) {
    case 'worked':
    case 'paid':
      return { bg: c.nileTint, fg: 'nile' };
    case 'leave':
    case 'due':
      return { bg: c.brassTint, fg: 'brass' };
    case 'holiday':
      return { bg: c.lapisTint, fg: 'lapis' };
    case 'off':
      return { fg: 'inkMuted' };
    default:
      return { fg: 'ink' };
  }
}

/** Month grid starting on Sunday. Tap a day to change it (work days). */
export function CalendarMonth({
  month,
  today,
  states = {},
  onPressDay,
}: {
  month: IsoDate;
  today?: IsoDate;
  states?: Record<IsoDate, CalendarDayState>;
  onPressDay?: (date: IsoDate) => void;
}) {
  const { colors } = useTheme();
  const days = monthDays(month);
  const cells: (IsoDate | null)[] = [...Array.from({ length: weekday(days[0]!) }, () => null), ...days];
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {DOW.map((d) => (
          <Text key={d} variant="caption" tone="muted" style={{ flex: 1, textAlign: 'center', paddingBottom: 4 }}>
            {d}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 }}>
        {cells.map((date, i) => {
          const state = date ? states[date] : undefined;
          const sc = stateColors(colors, state);
          return (
            <View key={date ?? `e${i}`} style={{ width: `${100 / 7}%`, paddingHorizontal: 2 }}>
              {date ? (
                <Pressable
                  disabled={!onPressDay}
                  onPress={() => onPressDay?.(date)}
                  accessibilityRole={onPressDay ? 'button' : undefined}
                  accessibilityLabel={`${Number(date.slice(8))}${state ? `, ${state}` : ''}${date === today ? ', today' : ''}`}
                  style={{
                    aspectRatio: 1,
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: sc.bg,
                    borderWidth: date === today ? 1.5 : 0,
                    borderColor: colors.ink,
                  }}
                >
                  <Text variant="figure" tone={sc.fg === 'inkMuted' ? 'muted' : (sc.fg as 'ink' | 'nile' | 'brass' | 'lapis')}>
                    {Number(date.slice(8))}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}
