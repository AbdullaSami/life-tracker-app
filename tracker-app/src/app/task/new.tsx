import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { DateTimePicker } from '@/components/ui/date-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { dayStartIso, dueDayPresets, isoDate, taskPriorities, taskPriorityLabel, taskStatuses, taskStatusLabel, todayIn, type Task, type TaskPriority, type TaskStatus } from '@life/domain';
import { Button, Chips, Field, Input, Panel, Row, Segmented, Switch, Text } from '@/components/ui';
import { phoneTz, useDeleteTask, useMilestones, useProjects, useSaveTask, useTask } from '@/lib/tasks';
import { makeStyles, useTheme } from '@/theme';

/** Add a task (from the + button), or edit one (?id=). Title, project, due date, priority. */
export default function TaskSheet() {
  const { id, project } = useLocalSearchParams<{ id?: string; project?: string }>();
  const task = useTask(id);
  if (id && !task.data) {
    return <Shell title="Edit task">{<Text tone="muted">{task.isPending ? 'Loading…' : 'This task was deleted.'}</Text>}</Shell>;
  }
  return <TaskForm key={task.data?.id ?? 'new'} task={task.data} defaultProject={project ?? null} />;
}

function Shell({ title, children, onSave }: { title: string; children: ReactNode; onSave?: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
        <Row between>
          <Button variant="ghost" onPress={() => router.back()}>
            Cancel
          </Button>
          <Text variant="section" accessibilityRole="header">
            {title}
          </Text>
          {onSave ? (
            <Button variant="ghost" onPress={onSave}>
              Save
            </Button>
          ) : (
            <View style={{ width: 64 }} />
          )}
        </Row>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function TaskForm({ task, defaultProject }: { task?: Task; defaultProject: string | null }) {
  const projects = useProjects().data ?? [];
  const save = useSaveTask();
  const remove = useDeleteTask();
  const s = useStyles();
  const { colors } = useTheme();
  const today = todayIn(phoneTz);

  const due = task?.dueAt ? new Date(task.dueAt) : null;
  const timed = !!due && !(due.getHours() === 0 && due.getMinutes() === 0);
  const [title, setTitle] = useState(task?.title ?? '');
  const [projectId, setProjectId] = useState<string | null>(task ? task.projectId : defaultProject);
  const [day, setDay] = useState<Date | null>(due);
  const [withTime, setWithTime] = useState(timed);
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'normal');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [start, setStart] = useState<Date | null>(task?.startAt ? new Date(task.startAt) : null);
  const [milestoneId, setMilestoneId] = useState<string | null>(task?.milestoneId ?? null);
  const [phone, setPhone] = useState(task?.ctaPhone ?? '');
  const [phoneLabel, setPhoneLabel] = useState(task?.ctaLabel ?? '');
  const milestones = (useMilestones(projectId ?? '').data ?? []).filter((m) => !m.done || m.id === task?.milestoneId);

  const open = projects.filter((p) => p.status === 'active' || p.status === 'on_hold' || p.id === task?.projectId);
  const project = projects.find((p) => p.id === projectId);
  const presets = dueDayPresets(today);
  const dayIso = day ? isoDate(new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()))) : null;
  const chipValue = !dayIso ? ['none'] : presets.some((p) => p.day === dayIso) ? [dayIso] : [];

  function pickProject() {
    const options = ['No project', ...open.map((p) => p.name), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Project', options, cancelButtonIndex: options.length - 1, tintColor: colors.nile }, (i) => {
      if (i === 0) {
        setProjectId(null);
        setMilestoneId(null);
      } else if (i <= open.length) {
        setProjectId(open[i - 1]!.id);
        setMilestoneId(null);
      }
    });
  }

  function pickMilestone() {
    const options = ['No milestone', ...milestones.map((m) => m.title), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Milestone', options, cancelButtonIndex: options.length - 1, tintColor: colors.nile }, (i) => {
      if (i === 0) setMilestoneId(null);
      else if (i <= milestones.length) setMilestoneId(milestones[i - 1]!.id);
    });
  }

  function submit() {
    if (!title.trim()) return Alert.alert('Name the task', 'For example “Send the homepage draft”.');
    const dueAt = !day || !dayIso ? null : withTime ? day.toISOString() : dayStartIso(dayIso, phoneTz);
    const number = phone.trim();
    if (number && !/^\+?[0-9 ()-]{5,20}$/.test(number)) return Alert.alert('Check the number', 'Use digits, like +20 100 123 4567.');
    save.mutate(
      {
        id: task?.id,
        input: {
          title: title.trim(),
          projectId,
          milestoneId: projectId ? milestoneId : null,
          startAt: start ? start.toISOString() : null,
          dueAt,
          ctaPhone: number || null,
          ctaLabel: number ? phoneLabel.trim() || null : null,
          priority,
          status,
          notes: notes.trim() || null,
        },
      },
      { onError: (e) => Alert.alert('Could not save', e.message) },
    );
    router.back();
  }

  function confirmDelete() {
    if (!task) return;
    Alert.alert(`Delete “${task.title}”?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          remove.mutate(task.id, { onError: (e) => Alert.alert('Could not delete', e.message) });
          router.back();
        },
      },
    ]);
  }

  const setPreset = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
    const next = new Date(y, m - 1, d, day?.getHours() ?? 9, day?.getMinutes() ?? 0);
    setDay(next);
  };

  return (
    <Shell title={task ? 'Edit task' : 'Add task'} onSave={submit}>
      <Input value={title} onChangeText={setTitle} placeholder="Send the homepage draft" autoFocus={!task} accessibilityLabel="Task" returnKeyType="done" maxLength={200} />

      <Panel list>
        <Pressable onPress={pickProject} accessibilityRole="button" accessibilityLabel={`Project: ${project?.name ?? 'No project'}`} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
          <Text style={{ flex: 1 }}>Project</Text>
          <Text tone="muted">{project?.name ?? 'No project'}</Text>
        </Pressable>
        {projectId && milestones.length ? (
          <Pressable onPress={pickMilestone} accessibilityRole="button" accessibilityLabel={`Milestone: ${milestones.find((m) => m.id === milestoneId)?.title ?? 'No milestone'}`} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
            <Text style={{ flex: 1 }}>Milestone</Text>
            <Text tone="muted">{milestones.find((m) => m.id === milestoneId)?.title ?? 'No milestone'}</Text>
          </Pressable>
        ) : null}
        <View style={s.row}>
          <Text style={{ flex: 1 }}>Start</Text>
          {start ? (
            <DateTimePicker value={start} mode="datetime" display="compact" onChange={(_, d) => d && setStart(d)} accentColor={colors.nile} accessibilityLabel="Start" />
          ) : (
            <Text tone="muted">No start</Text>
          )}
          <Switch value={!!start} onValueChange={(on) => setStart(on ? new Date() : null)} label="Has a start" />
        </View>
        <View style={s.row}>
          <Text style={{ flex: 1 }}>Due</Text>
          {day ? (
            <DateTimePicker
              value={day}
              mode={withTime ? 'datetime' : 'date'}
              display="compact"
              onChange={(_, d) => d && setDay(d)}
              accentColor={colors.nile}
              accessibilityLabel="Due date"
            />
          ) : (
            <Text tone="muted">No date</Text>
          )}
        </View>
        {day ? (
          <View style={s.row}>
            <Text style={{ flex: 1 }}>At a time</Text>
            <Switch value={withTime} onValueChange={setWithTime} label="Due at a time" />
          </View>
        ) : null}
      </Panel>

      <Chips
        label="Due"
        value={chipValue}
        onChange={(v) => {
          const picked = v.find((x) => !chipValue.includes(x));
          if (!picked) return;
          if (picked === 'none') setDay(null);
          else setPreset(picked);
        }}
        options={[...presets.map((p) => ({ value: p.day, label: p.label })), { value: 'none', label: 'No date' }]}
      />

      <Field label="Priority">
        <Segmented label="Priority" value={priority} onChange={setPriority} options={taskPriorities.map((p) => ({ value: p, label: taskPriorityLabel[p] }))} />
      </Field>
      {task ? (
        <Field label="Status">
          <Segmented label="Status" value={status} onChange={setStatus} options={taskStatuses.map((x) => ({ value: x, label: taskStatusLabel[x] }))} />
        </Field>
      ) : null}
      <Field label="Call button">
        <Input value={phone} onChangeText={setPhone} placeholder="+20 100 123 4567" keyboardType="phone-pad" accessibilityLabel="Phone number" />
        {phone.trim() ? <Input value={phoneLabel} onChangeText={setPhoneLabel} placeholder="Button says: Call Hany" accessibilityLabel="Button label" maxLength={40} /> : null}
      </Field>
      <Field label="Notes">
        <Input value={notes} onChangeText={setNotes} multiline placeholder="Anything to remember" accessibilityLabel="Notes" />
      </Field>

      <Button variant="primary" block onPress={submit}>
        {task ? 'Save changes' : 'Add task'}
      </Button>
      {task ? (
        <Button variant="danger" block onPress={confirmDelete}>
          Delete task
        </Button>
      ) : null}
    </Shell>
  );
}

const useStyles = makeStyles((c) => ({
  sheet: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 48, borderColor: c.line },
}));
