import { Pressable, RefreshControl, View } from 'react-native';
import { Alert } from '@/lib/dialogs';
import { router } from 'expo-router';
import { courseSource, courseStatusLabel, courseStatusTone, formatMinutes, phaseTitle, type Course } from '@life/domain';
import { Badge, Button, Empty, Panel, ProgressBar, Row, Screen, ScreenHeader, Section, StatTile, Stats, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useCourses, useCreatePhase, useDeletePhase, useLearningSummary, useLogStudy, usePhases, useRenamePhase } from '@/lib/learning';
import { makeStyles } from '@/theme';

/** The courses by phase, time studied this week, and a one-tap "Log 30 min". */
export default function LearningScreen() {
  const courses = useCourses();
  const summary = useLearningSummary();
  const log = useLogStudy();
  const phaseList = usePhases();
  const addPhase = useCreatePhase();
  const renamePhase = useRenamePhase();
  const removePhase = useDeletePhase();
  const s = useStyles();
  const sum = summary.data;
  const list = courses.data ?? [];
  const refresh = () => void Promise.all([courses.refetch(), summary.refetch(), phaseList.refetch()]);
  const fail = (title: string) => (e: Error) => Alert.alert(title, e.message);

  // Phases you added come first even when empty; courses in a phase: in progress, then done, then not started
  const order = { in_progress: 0, done: 1, not_started: 2 } as const;
  const phases = (phaseList.data ?? []).map((p) => ({
    phase: p.phase,
    name: p.name,
    items: list.filter((c) => c.phase === p.phase).sort((a, b) => order[a.status] - order[b.status] || a.position - b.position),
  }));

  const current = sum?.current ? list.find((c) => c.id === sum.current!.id) : undefined;
  const open = (c: Course) => router.push({ pathname: '/course/[id]', params: { id: c.id } });

  function newPhase() {
    Alert.prompt('New phase', 'What is it called? For example CS foundations.', (name) => {
      if (name?.trim()) addPhase.mutate(name.trim(), { onError: fail('Could not add the phase') });
    });
  }

  function renameIt(p: { phase: number; name: string }) {
    Alert.prompt(
      `Phase ${p.phase}`,
      'Rename it',
      (name) => {
        if (name?.trim() && name.trim() !== p.name) renamePhase.mutate({ phase: p.phase, name: name.trim() }, { onError: fail('Could not rename') });
      },
      'plain-text',
      p.name,
    );
  }

  function deleteIt(p: { phase: number; name: string; items: Course[] }) {
    const what = p.items.length ? `${p.items.length} ${p.items.length === 1 ? 'course' : 'courses'} and their study time go with it.` : undefined;
    Alert.alert(`Delete phase ${p.phase}, ${p.name}?`, what, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => removePhase.mutate(p.phase, { onError: fail('Could not delete') }) },
    ]);
  }

  function log30() {
    if (!current) return;
    log.mutate({ courseId: current.id, minutes: 30 }, { onError: (e) => Alert.alert('Could not log the time', e.message) });
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={courses.isRefetching || summary.isRefetching} onRefresh={refresh} />}>
      <ScreenHeader title="Learning" />
      <Row gap={8}>
        <Button size="sm" onPress={newPhase}>
          Add phase
        </Button>
        <Button size="sm" onPress={() => router.push({ pathname: '/course/new' })} disabled={!phases.length}>
          Add course
        </Button>
      </Row>

      {sum ? (
        <Stats>
          <StatTile label="Courses done" value={`${sum.done} of ${sum.total}`} />
          <StatTile label="This week" value={sum.minutesThisWeek ? formatMinutes(sum.minutesThisWeek) : '0 h'} unit={sum.goalMinutesPerWeek ? `goal ${formatMinutes(sum.goalMinutesPerWeek)}` : undefined} />
        </Stats>
      ) : null}
      {sum && sum.goalMinutesPerWeek ? <ProgressBar share={(sum.minutesThisWeek / sum.goalMinutesPerWeek) * 100} tone="lapis" label="Study time this week against the goal" /> : null}

      {current ? (
        <Panel>
          <Text variant="label" tone="muted">
            Studying now
          </Text>
          <Text variant="bodyMedium">{[current.title, sum?.current?.progress].filter(Boolean).join(', ')}</Text>
          <Row gap={8}>
            <Button variant="primary" size="sm" onPress={log30} disabled={log.isPending} accessibilityLabel={`Log 30 minutes on ${current.title}`}>
              Log 30 min
            </Button>
            <Button size="sm" onPress={() => open(current)}>
              More
            </Button>
          </Row>
        </Panel>
      ) : null}

      {!courses.data ? (
        <QueryState error={courses.error} onRetry={() => courses.refetch()} />
      ) : phases.length === 0 ? (
        <Panel>
          <Empty>Nothing here yet. Add a phase, then the courses in it.</Empty>
        </Panel>
      ) : (
        phases.map((p) => (
          <Section key={p.phase} title={phaseTitle(p.phase, p.name, p.items.filter((c) => c.status === 'done').length, p.items.length)}>
            <Panel list>
              {p.items.length === 0 ? <Empty>No courses in this phase yet.</Empty> : null}
              {p.items.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => open(c)}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.title}, ${courseSource(c)}, ${courseStatusLabel[c.status]}`}
                  style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text>{c.title}</Text>
                    <Text variant="label" tone="muted">
                      {courseSource(c)}
                    </Text>
                  </View>
                  <Badge tone={courseStatusTone[c.status]}>{courseStatusLabel[c.status]}</Badge>
                </Pressable>
              ))}
            </Panel>
            <Row gap={8}>
              <Button size="sm" variant="ghost" onPress={() => router.push({ pathname: '/course/new', params: { phase: String(p.phase) } })}>
                Add course
              </Button>
              <Button size="sm" variant="ghost" onPress={() => renameIt(p)}>
                Rename
              </Button>
              <Button size="sm" variant="ghost" onPress={() => deleteIt(p)}>
                Delete phase
              </Button>
            </Row>
          </Section>
        ))
      )}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56 },
}));
