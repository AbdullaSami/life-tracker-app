import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams } from 'expo-router';
import { courseHoursLabel, courseProgress, courseSource, courseStatuses, courseStatusLabel, formatDayMonth, formatMinutes, type Course, type StudySession } from '@life/domain';
import { Button, Chips, Empty, Field, Input, ListRow, Panel, Row, Segmented, Text } from '@/components/ui';
import { useCourse, useDeleteCourse, useDeleteStudySession, useLogStudy, usePhases, useStudySessions, useUpdateCourse, useUpdateStudySession } from '@/lib/learning';
import { makeStyles, useTheme } from '@/theme';

const QUICK = ['15', '30', '45', '60', '90'] as const;

/** One course: status, how far you are, log study time, notes and the course page. */
export default function CourseSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const course = useCourse(id);
  const { colors } = useTheme();
  if (!course.data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 24 }}>
        <Empty>{course.isPending ? 'Loading…' : 'This course was removed.'}</Empty>
      </View>
    );
  }
  return <Detail course={course.data} />;
}

function Detail({ course: c }: { course: Course }) {
  const update = useUpdateCourse();
  const log = useLogStudy();
  const sessions = useStudySessions(c.id);
  const removeSession = useDeleteStudySession();
  const editSession = useUpdateStudySession();
  const removeCourse = useDeleteCourse();
  const phases = usePhases().data ?? [];
  const [notes, setNotes] = useState(c.notes ?? '');
  const [title, setTitle] = useState(c.title);
  const [provider, setProvider] = useState(c.provider ?? '');
  const [platform, setPlatform] = useState(c.platform ?? '');
  const [hours, setHours] = useState(c.hours?.toString() ?? '');
  const [link, setLink] = useState(c.url ?? '');
  const s = useStyles();
  const { colors } = useTheme();
  const onError = (title: string) => (e: Error) => Alert.alert(title, e.message);
  const save = (patch: Parameters<typeof update.mutate>[0]['patch']) => update.mutate({ id: c.id, patch }, { onError: onError('Could not save') });

  function setSections() {
    Alert.prompt(
      'Sections',
      'How many sections are done, and how many in total? For example 7 of 18.',
      (value) => {
        const m = value?.match(/(\d+)\D+(\d+)/);
        if (!m) return Alert.alert('Write it like 7 of 18');
        const done = Number(m[1]);
        const total = Number(m[2]);
        if (!total || done > total) return Alert.alert('Done sections cannot be more than the total');
        save({ sectionsDone: done, sectionsTotal: total });
      },
      'plain-text',
      c.sectionsTotal ? `${c.sectionsDone ?? 0} of ${c.sectionsTotal}` : '',
    );
  }

  function step(by: number) {
    if (!c.sectionsTotal) return setSections();
    const next = Math.max(0, Math.min(c.sectionsTotal, (c.sectionsDone ?? 0) + by));
    if (next !== c.sectionsDone) save({ sectionsDone: next });
  }

  function confirmRemove(id: string, label: string) {
    Alert.alert(`Delete ${label}?`, undefined, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => removeSession.mutate(id, { onError: onError('Could not delete') }) },
    ]);
  }

  function pickPhase() {
    const options = [...phases.map((p) => `Phase ${p.phase} · ${p.name}`), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Move to phase', options, cancelButtonIndex: options.length - 1 }, (i) => {
      const p = phases[i];
      if (p && p.phase !== c.phase) save({ phase: p.phase });
    });
  }

  function saveHours() {
    const n = hours.trim() === '' ? null : Math.max(1, Math.round(Number(hours)));
    if (n !== null && !Number.isFinite(n)) return Alert.alert('Hours must be a number');
    if (n !== c.hours) save({ hours: n });
  }

  function saveLink() {
    const v = link.trim();
    if (v !== (c.url ?? '')) save({ url: v || null });
  }

  function confirmDeleteCourse() {
    const logged = c.minutesLogged ? ` The ${formatMinutes(c.minutesLogged)} you logged on it goes too.` : '';
    Alert.alert(`Delete ${c.title}?`, logged.trim() || undefined, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => removeCourse.mutate(c.id, { onSuccess: () => router.back(), onError: onError('Could not delete') }) },
    ]);
  }

  /** Tap a session to change its minutes, day or note, or to delete it. */
  function sessionMenu(x: StudySession) {
    const label = `${formatMinutes(x.minutes)} on ${formatDayMonth(x.studiedOn)}`;
    const patch = (p: Parameters<typeof editSession.mutate>[0]['patch']) => editSession.mutate({ id: x.id, patch: p }, { onError: onError('Could not save') });
    const options = ['Change minutes', 'Change day', 'Change note', 'Delete', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: label, options, destructiveButtonIndex: 3, cancelButtonIndex: 4 }, (i) => {
      if (i === 0) {
        Alert.prompt('Minutes', undefined, (v) => {
          const m = Math.round(Number(v));
          if (!Number.isFinite(m) || m < 1 || m > 1440) return Alert.alert('Enter the minutes, like 45');
          patch({ minutes: m });
        }, 'plain-text', String(x.minutes));
      } else if (i === 1) {
        Alert.prompt('Day', 'Write it like 2026-12-09', (v) => {
          if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return Alert.alert('Write the day like 2026-12-09');
          patch({ studiedOn: v.trim() });
        }, 'plain-text', x.studiedOn);
      } else if (i === 2) {
        Alert.prompt('Note', undefined, (v) => patch({ note: v?.trim() || null }), 'plain-text', x.note ?? '');
      } else if (i === 3) confirmRemove(x.id, label);
    });
  }

  const progress = courseProgress(c);
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
        <Row between>
          <Button variant="ghost" onPress={() => router.back()}>
            Close
          </Button>
          <View style={{ width: 64 }} />
        </Row>
        <View style={{ gap: 4 }}>
          <Input
            value={title}
            onChangeText={setTitle}
            onBlur={() => (title.trim() && title.trim() !== c.title ? save({ title: title.trim() }) : setTitle(c.title))}
            accessibilityLabel="Title"
            style={{ fontWeight: '600' }}
          />
          <Text variant="label" tone="muted">
            {[courseSource(c), courseHoursLabel(c)].filter(Boolean).join(' · ')}
          </Text>
        </View>

        <Panel list>
          <ListRow label="Phase" value={`${c.phase} · ${c.phaseName}`} onPress={pickPhase} />
        </Panel>
        <Row gap={12}>
          <View style={{ flex: 1 }}>
            <Field label="Taught by">
              <Input value={provider} onChangeText={setProvider} onBlur={() => provider.trim() !== (c.provider ?? '') && save({ provider: provider.trim() || null })} accessibilityLabel="Taught by" />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Platform">
              <Input value={platform} onChangeText={setPlatform} onBlur={() => platform.trim() !== (c.platform ?? '') && save({ platform: platform.trim() || null })} accessibilityLabel="Platform" />
            </Field>
          </View>
        </Row>
        <Row gap={12}>
          <View style={{ flex: 1 }}>
            <Field label="Estimated hours">
              <Input value={hours} onChangeText={setHours} onBlur={saveHours} keyboardType="number-pad" accessibilityLabel="Estimated hours" />
            </Field>
          </View>
          <View style={{ flex: 2 }}>
            <Field label="Course page">
              <Input value={link} onChangeText={setLink} onBlur={saveLink} autoCapitalize="none" keyboardType="url" placeholder="https://" accessibilityLabel="Course page" />
            </Field>
          </View>
        </Row>

        <Segmented label="Status" value={c.status} onChange={(status) => save({ status })} options={courseStatuses.map((x) => ({ value: x, label: courseStatusLabel[x] }))} />

        <Panel list>
          <View style={s.row}>
            <Pressable onPress={setSections} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={progress ? `Progress: ${progress}. Change` : 'Set sections'}>
              <Text>Progress</Text>
              <Text variant="label" tone="muted">
                {progress ?? 'Tap to set sections, like 7 of 18'}
              </Text>
            </Pressable>
            <Button size="sm" onPress={() => step(-1)} accessibilityLabel="One section back">
              −
            </Button>
            <Button size="sm" onPress={() => step(1)} accessibilityLabel="One more section done">
              +
            </Button>
          </View>
        </Panel>

        <Field label="Log study time">
          <Chips
            label="Log study time"
            value={[]}
            onChange={(v) => {
              const minutes = Number(v[0]);
              if (minutes) log.mutate({ courseId: c.id, minutes }, { onError: onError('Could not log the time') });
            }}
            options={QUICK.map((m) => ({ value: m, label: `+ ${formatMinutes(Number(m))}` }))}
          />
        </Field>

        <Field label="Notes">
          <Input value={notes} onChangeText={setNotes} onBlur={() => notes !== (c.notes ?? '') && save({ notes: notes.trim() || null })} multiline placeholder="Where you stopped, what is next" accessibilityLabel="Notes" />
        </Field>

        {c.url ? (
          <Button icon="book" onPress={() => void WebBrowser.openBrowserAsync(c.url!)}>
            Open the course page
          </Button>
        ) : null}

        <Field label={c.minutesLogged ? `Study sessions · ${formatMinutes(c.minutesLogged)} in all` : 'Study sessions'}>
          <Panel list>
            {!sessions.data?.length ? (
              <Empty>{sessions.isPending ? 'Loading…' : 'No time logged yet.'}</Empty>
            ) : (
              sessions.data.map((x) => (
                <Pressable
                  key={x.id}
                  onPress={() => sessionMenu(x)}
                  onLongPress={() => confirmRemove(x.id, `${formatMinutes(x.minutes)} on ${formatDayMonth(x.studiedOn)}`)}
                  accessibilityRole="button"
                  accessibilityHint="Tap to change or delete"
                  style={s.row}
                >
                  <Text style={{ flex: 1 }}>{formatDayMonth(x.studiedOn)}</Text>
                  <Text tone="muted">{[formatMinutes(x.minutes), x.note].filter(Boolean).join(' · ')}</Text>
                </Pressable>
              ))
            )}
          </Panel>
        </Field>

        <Button variant="danger" onPress={confirmDeleteCourse} disabled={removeCourse.isPending}>
          Delete course
        </Button>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles(() => ({
  sheet: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, minHeight: 48 },
}));
