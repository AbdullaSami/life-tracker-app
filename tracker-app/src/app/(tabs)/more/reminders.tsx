import { Pressable, RefreshControl } from 'react-native';
import { router, Stack as RouterStack } from 'expo-router';
import { formatTime, formatWeekdayDay, reminderLinkLabel, reminderSection, reminderTone, reminderWhen, repeatLabel, todayIn, type AutoReminder, type Reminder } from '@life/domain';
import { Empty, Icon, Panel, Screen, Section, Text, TodayItem } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useAutomaticReminders, useReminders } from '@/lib/reminders';
import { phoneTz } from '@/lib/tasks';
import { makeStyles } from '@/theme';

type Item = { key: string; day: string; at: string; tone: ReturnType<typeof reminderTone>; title: string; detail: string; open: () => void };

/** "repeats monthly", "repeats Sun to Thu" */
const repeats = (r: Reminder) => {
  const label = repeatLabel(r.repeat, r.repeatDays);
  return `repeats ${/^(Daily|Weekly|Monthly|Yearly|Every)/.test(label) ? label.toLowerCase() : label}`;
};

/** Upcoming reminders by Today, This week and Later. Dot colour = what it is linked to. */
export default function RemindersScreen() {
  const own = useReminders();
  const auto = useAutomaticReminders();
  const s = useStyles();
  const today = todayIn(phoneTz);
  const refresh = () => void Promise.all([own.refetch(), auto.refetch()]);

  const fromOwn = (r: Reminder): Item => {
    const day = todayIn(phoneTz, new Date(r.dueAt));
    const when = day === today ? formatTime(r.dueAt, phoneTz) : reminderWhen(r.dueAt, today, phoneTz);
    const extra = r.repeat !== 'none' ? repeats(r) : r.linkedTo ? `linked to ${reminderLinkLabel[r.linkedTo.kind].toLowerCase()} ${r.linkedTo.label}` : r.notes;
    return { key: r.id, day, at: r.dueAt, tone: reminderTone(r.linkedTo?.kind), title: r.title, detail: [when, extra].filter(Boolean).join(' · '), open: () => router.push({ pathname: '/reminder/new', params: { id: r.id } }) };
  };
  const fromAuto = (a: AutoReminder): Item => ({
    key: `${a.subscriptionId}-${a.on}-${a.kind}`,
    day: a.on,
    at: `${a.on}T07:00`,
    tone: reminderTone(a.kind),
    title: a.title,
    detail: [a.on === today ? 'Today' : formatWeekdayDay(a.on, today), a.detail.replace(/^Due [^·]+· /, '')].join(' · '),
    open: () => router.push({ pathname: '/subscription/[id]', params: { id: a.subscriptionId } }),
  });

  const items = [...(own.data ?? []).map(fromOwn), ...(auto.data ?? []).map(fromAuto)].sort((a, b) => a.at.localeCompare(b.at));
  const sections = (['today', 'week', 'later'] as const)
    .map((k) => ({ title: k === 'today' ? 'Today' : k === 'week' ? 'This week' : 'Later', items: items.filter((i) => reminderSection(i.day, today) === k) }))
    .filter((x) => x.items.length);

  return (
    <Screen refreshControl={<RefreshControl refreshing={own.isRefetching || auto.isRefetching} onRefresh={refresh} />}>
      <RouterStack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/reminder/new')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Add reminder">
              <Icon name="plus" color="nile" />
            </Pressable>
          ),
        }}
      />
      {!own.data ? (
        <QueryState error={own.error} onRetry={() => own.refetch()} />
      ) : sections.length === 0 ? (
        <Panel>
          <Empty>{'No reminders.\nTap + to add one for a call, a study session or an invoice.'}</Empty>
        </Panel>
      ) : (
        sections.map((sec) => (
          <Section key={sec.title} title={sec.title}>
            <Panel list>
              {sec.items.map((i) => (
                <Pressable key={i.key} onPress={i.open} accessibilityRole="button" style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
                  <TodayItem tone={i.tone} title={i.title} detail={i.detail} />
                </Pressable>
              ))}
            </Panel>
          </Section>
        ))
      )}
      <Text variant="label" tone="muted">
        Bill and trial reminders are created automatically from Subscriptions and bills.
      </Text>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  row: { paddingVertical: 12 },
}));
