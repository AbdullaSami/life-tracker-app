import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { DateTimePicker } from '@/components/ui/date-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { reminderLinkLabel, repeatLabel, WEEKDAYS, type Reminder, type ReminderLinkKind, type ReminderRepeat } from '@life/domain';
import { Button, Chips, Field, Input, Panel, Row, Text } from '@/components/ui';
import { useCourses } from '@/lib/learning';
import { useDeleteReminder, useReminder, useSaveReminder } from '@/lib/reminders';
import { useSubscriptions } from '@/lib/subscriptions';
import { useProjects, useTasks } from '@/lib/tasks';
import { useJobs } from '@/lib/work';
import { makeStyles, useTheme } from '@/theme';

const REPEATS: { value: ReminderRepeat | 'workdays'; label: string }[] = [
  { value: 'none', label: 'Once' },
  { value: 'daily', label: 'Daily' },
  { value: 'workdays', label: 'Sun to Thu' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];
const WORKDAYS = [0, 1, 2, 3, 4];
const KINDS: ReminderLinkKind[] = ['task', 'project', 'subscription', 'course', 'job'];

/** Add a reminder (from + or the Reminders list), or edit one (?id=). One time or repeating, linked to a task, bill or course. */
export default function ReminderSheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const reminder = useReminder(id);
  const { colors } = useTheme();
  if (id && !reminder.data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 24 }}>
        <Text tone="muted">{reminder.isPending ? 'Loading…' : 'This reminder was deleted or already sent.'}</Text>
      </View>
    );
  }
  return <ReminderForm key={reminder.data?.id ?? 'new'} reminder={reminder.data} />;
}

function nextHour(): Date {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d;
}

function ReminderForm({ reminder }: { reminder?: Reminder }) {
  const save = useSaveReminder();
  const remove = useDeleteReminder();
  const s = useStyles();
  const { colors } = useTheme();
  const tasks = useTasks().data ?? [];
  const projects = useProjects().data ?? [];
  const subs = useSubscriptions().data ?? [];
  const courses = useCourses().data ?? [];
  const jobs = useJobs().data ?? [];

  const isWorkdays = reminder?.repeat === 'weekly' && reminder.repeatDays?.join() === WORKDAYS.join();
  const [title, setTitle] = useState(reminder?.title ?? '');
  const [when, setWhen] = useState(() => (reminder ? new Date(reminder.dueAt) : nextHour()));
  const [repeat, setRepeat] = useState<ReminderRepeat | 'workdays'>(isWorkdays ? 'workdays' : (reminder?.repeat ?? 'none'));
  const [days, setDays] = useState<string[]>((reminder?.repeat === 'weekly' && !isWorkdays ? reminder.repeatDays : null)?.map(String) ?? []);
  const [link, setLink] = useState<{ kind: ReminderLinkKind; id: string; label: string } | null>(reminder?.linkedTo ?? null);
  const [notes, setNotes] = useState(reminder?.notes ?? '');

  const options: Record<ReminderLinkKind, { id: string; label: string }[]> = {
    task: tasks.filter((t) => t.status !== 'done').map((t) => ({ id: t.id, label: t.title })),
    project: projects.filter((p) => p.status === 'active' || p.status === 'on_hold').map((p) => ({ id: p.id, label: p.name })),
    subscription: subs.filter((x) => x.status === 'active').map((x) => ({ id: x.id, label: x.name })),
    course: courses.filter((c) => c.status !== 'done').map((c) => ({ id: c.id, label: c.title })),
    job: jobs.map((j) => ({ id: j.id, label: j.name })),
  };

  function pickLink() {
    const kinds = KINDS.filter((k) => options[k].length);
    const labels = ['Nothing', ...kinds.map((k) => reminderLinkLabel[k]), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Link to', options: labels, cancelButtonIndex: labels.length - 1, tintColor: colors.nile }, (i) => {
      if (i === 0) return setLink(null);
      const kind = kinds[i - 1];
      if (!kind) return;
      const items = options[kind];
      ActionSheetIOS.showActionSheetWithOptions(
        { title: reminderLinkLabel[kind], options: [...items.map((o) => o.label), 'Cancel'], cancelButtonIndex: items.length, tintColor: colors.nile },
        (j) => {
          const item = items[j];
          if (item) setLink({ kind, ...item });
        },
      );
    });
  }

  const repeatDays = repeat === 'workdays' ? WORKDAYS : repeat === 'weekly' && days.length ? days.map(Number).sort() : null;
  const realRepeat: ReminderRepeat = repeat === 'workdays' ? 'weekly' : repeat;

  function submit() {
    if (!title.trim()) return Alert.alert('Name the reminder', 'For example “Call with the Silver Screen client”.');
    const links = Object.fromEntries(KINDS.map((k) => [`${k}Id`, link?.kind === k ? link.id : null]));
    save.mutate(
      { id: reminder?.id, input: { title: title.trim(), dueAt: when.toISOString(), repeat: realRepeat, repeatDays, notes: notes.trim() || null, ...links, ...(reminder ? { done: false } : {}) } },
      { onError: (e) => Alert.alert('Could not save', e.message) },
    );
    router.back();
  }

  function confirm(kind: 'delete' | 'done') {
    if (!reminder) return;
    Alert.alert(kind === 'delete' ? `Delete “${reminder.title}”?` : `Mark “${reminder.title}” done?`, kind === 'done' && reminder.repeat !== 'none' ? 'It stops repeating.' : undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: kind === 'delete' ? 'Delete' : 'Done',
        style: kind === 'delete' ? 'destructive' : 'default',
        onPress: () => {
          if (kind === 'delete') remove.mutate(reminder.id, { onError: (e) => Alert.alert('Could not delete', e.message) });
          else save.mutate({ id: reminder.id, input: { done: true } }, { onError: (e) => Alert.alert('Could not save', e.message) });
          router.back();
        },
      },
    ]);
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
        <Row between>
          <Button variant="ghost" onPress={() => router.back()}>
            Cancel
          </Button>
          <Text variant="section" accessibilityRole="header">
            {reminder ? 'Edit reminder' : 'Add reminder'}
          </Text>
          <Button variant="ghost" onPress={submit}>
            Save
          </Button>
        </Row>

        <Input value={title} onChangeText={setTitle} placeholder="Call with Silver Screen client" autoFocus={!reminder} accessibilityLabel="Reminder" maxLength={200} />

        <Panel list>
          <View style={s.row}>
            <Text style={{ flex: 1 }}>When</Text>
            <DateTimePicker value={when} mode="datetime" display="compact" minuteInterval={5} onChange={(_, d) => d && setWhen(d)} accentColor={colors.nile} accessibilityLabel="Date and time" />
          </View>
          <Pressable onPress={pickLink} accessibilityRole="button" accessibilityLabel={`Linked to: ${link ? link.label : 'nothing'}`} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
            <Text style={{ flex: 1 }}>Linked to</Text>
            <Text tone="muted" numberOfLines={1} style={{ maxWidth: '60%' }}>
              {link ? `${reminderLinkLabel[link.kind]}: ${link.label}` : 'Nothing'}
            </Text>
          </Pressable>
        </Panel>

        <Field label={`Repeats · ${repeatLabel(realRepeat, repeatDays)}`}>
          <Chips label="Repeats" value={[repeat]} onChange={(v) => setRepeat((v.find((x) => x !== repeat) as typeof repeat | undefined) ?? repeat)} options={REPEATS} />
        </Field>
        {repeat === 'weekly' ? (
          <Field label="On">
            <Chips label="On these days" value={days} onChange={setDays} options={WEEKDAYS.map((d, i) => ({ value: String(i), label: d.slice(0, 3) }))} />
          </Field>
        ) : null}

        <Field label="Notes (shown in the notification)">
          <Input value={notes} onChangeText={setNotes} multiline placeholder="One week before it expires" accessibilityLabel="Notes" />
        </Field>

        <Button variant="primary" block onPress={submit}>
          {reminder ? 'Save changes' : 'Add reminder'}
        </Button>
        {reminder ? (
          <>
            <Button block onPress={() => confirm('done')}>
              Mark done
            </Button>
            <Button variant="danger" block onPress={() => confirm('delete')}>
              Delete reminder
            </Button>
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles(() => ({
  sheet: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 48 },
}));
