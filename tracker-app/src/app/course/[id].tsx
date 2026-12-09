import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { Alert } from '@/lib/dialogs';
import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams } from 'expo-router';
import { courseHoursLabel, courseProgress, courseSource, courseStatuses, courseStatusLabel, formatDayMonth, formatMinutes, type Course } from '@life/domain';
import { Button, Chips, Empty, Field, Input, Panel, Row, Segmented, Text } from '@/components/ui';
import { useCourse, useDeleteStudySession, useLogStudy, useStudySessions, useUpdateCourse } from '@/lib/learning';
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
  const [notes, setNotes] = useState(c.notes ?? '');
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
          <Text variant="section" accessibilityRole="header">
            {c.title}
          </Text>
          <Text variant="label" tone="muted">
            {[courseSource(c), courseHoursLabel(c)].filter(Boolean).join(' · ')}
          </Text>
        </View>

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
                  onLongPress={() => confirmRemove(x.id, `${formatMinutes(x.minutes)} on ${formatDayMonth(x.studiedOn)}`)}
                  accessibilityHint="Long press to delete"
                  style={s.row}
                >
                  <Text style={{ flex: 1 }}>{formatDayMonth(x.studiedOn)}</Text>
                  <Text tone="muted">{[formatMinutes(x.minutes), x.note].filter(Boolean).join(' · ')}</Text>
                </Pressable>
              ))
            )}
          </Panel>
        </Field>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles(() => ({
  sheet: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, minHeight: 48 },
}));
