import { useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import {
  addMonths,
  formatDayMonth,
  formatMonth,
  formatWeekdayDay,
  scheduleLabel,
  todayIn,
  trimHour,
  weekday,
  weekdaysLabel,
  workDayStatuses,
  workDayStatusLabel,
  type IsoDate,
  type WorkDayStatus,
  type WorkJobMonth,
} from '@life/domain';
import { CalendarMonth, Chips, Empty, Icon, Panel, Row, Screen, StatTile, Stats, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { phoneTz } from '@/lib/tasks';
import { useSetWorkDay, useWorkMonth } from '@/lib/work';
import { useTheme } from '@/theme';

/** A job's month: tap a day to mark it worked, off, leave or holiday. Weeks start on Sunday. */
export default function WorkDaysScreen() {
  const [month, setMonth] = useState(() => todayIn(phoneTz).slice(0, 7));
  const [jobId, setJobId] = useState<string | null>(null);
  const work = useWorkMonth(month);
  const setDay = useSetWorkDay(month);
  const { colors } = useTheme();
  const m = work.data;
  const job = m?.jobs.find((j) => j.job.id === jobId) ?? m?.jobs[0];
  const first = `${month}-01`;
  const shift = (by: number) => setMonth(addMonths(first, by).slice(0, 7));

  function pick(date: IsoDate) {
    if (!job || !m) return;
    const scheduled = !!job.job.schedule?.days.includes(weekday(date));
    const marked = job.marked.includes(date);
    const options = [...workDayStatuses.map((s) => workDayStatusLabel[s]), ...(marked ? [`As scheduled (${scheduled ? 'a work day' : 'off'})`] : []), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: `${formatWeekdayDay(date, m.today)} · ${job.job.name}`, options, cancelButtonIndex: options.length - 1, tintColor: colors.nile },
      (i) => {
        const status: WorkDayStatus | null | undefined = workDayStatuses[i] ?? (marked && i === workDayStatuses.length ? null : undefined);
        if (status === undefined) return;
        const run = (note?: string | null) => setDay.mutate({ jobId: job.job.id, day: date, status, note }, { onError: (e) => Alert.alert('Could not save', e.message) });
        if (status === 'worked' && job.job.kind === 'freelance') {
          Alert.prompt('What was it for?', 'It shows in the monthly summary.', [
            { text: 'Skip', style: 'cancel', onPress: () => run() },
            { text: 'Save', onPress: (v?: string) => run(v?.trim() || null) },
          ], 'plain-text', job.notes[date] ?? '');
        } else run();
      },
    );
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={work.isRefetching} onRefresh={() => void work.refetch()} />}>
      <Row between>
        <Pressable onPress={() => shift(-1)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Previous month">
          <Icon name="chevron-left" color="nile" />
        </Pressable>
        <Text variant="section" accessibilityRole="header">
          {formatMonth(first)}
        </Text>
        <Pressable onPress={() => shift(1)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Next month">
          <Icon name="chevron-right" color="nile" />
        </Pressable>
      </Row>

      {!m ? (
        <QueryState error={work.error} onRetry={() => work.refetch()} />
      ) : !job ? (
        <Panel>
          <Empty>No jobs yet. Add them on the dashboard, in Work days.</Empty>
        </Panel>
      ) : (
        <>
          <Chips label="Job" value={[job.job.id]} onChange={(v) => setJobId(v.find((x) => x !== job.job.id) ?? job.job.id)} options={m.jobs.map((j) => ({ value: j.job.id, label: j.job.name }))} />
          <Panel>
            <CalendarMonth month={first} today={m.today} states={job.days} onPressDay={pick} />
            <Legend />
          </Panel>
          <Stats>
            <StatTile label="Worked" value={worked(job)} />
            <StatTile label="Leave" value={job.leave.length ? `${job.leave.length} ${job.leave.length === 1 ? 'day' : 'days'}` : 'None'} unit={job.leave.length ? job.leave.map(formatDayMonth).join(', ') : undefined} />
            <StatTile label="Schedule" value={shortSchedule(job)} unit={job.job.schedule?.days.length ? weekdaysLabel(job.job.schedule.days) : undefined} />
          </Stats>
          <Text variant="label" tone="muted">
            {`Tap a day to mark it worked, off, leave or holiday. ${scheduleLabel(job.job.schedule)}.`}
          </Text>
        </>
      )}
    </Screen>
  );
}

/** "6 of 22 days", "4 evenings", "3 days" */
const worked = (j: WorkJobMonth) => (j.job.kind === 'freelance' || !j.job.schedule?.days.length ? `${j.worked} ${j.worked === 1 ? 'day' : 'days'}` : `${j.worked} of ${j.planned}`);

/** "9–17", "Free" */
const shortSchedule = (j: WorkJobMonth) => {
  const s = j.job.schedule;
  return s?.days.length ? `${trimHour(s.start).replace(/:00$/, '')}–${trimHour(s.end).replace(/:00$/, '')}` : 'Free';
};

function Legend() {
  const { colors } = useTheme();
  const items = [
    { label: 'Worked', color: colors.nileTint },
    { label: 'Leave', color: colors.brassTint },
    { label: 'Holiday', color: colors.lapisTint },
    { label: 'Off', color: 'transparent', border: colors.line },
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingTop: 12 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {items.map((i) => (
        <View key={i.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: i.color, borderWidth: i.border ? 1 : 0, borderColor: i.border }} />
          <Text variant="label" tone="muted">
            {i.label}
          </Text>
        </View>
      ))}
    </View>
  );
}
