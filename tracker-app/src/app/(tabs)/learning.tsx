import { Pressable, RefreshControl, View } from 'react-native';
import { Alert } from '@/lib/dialogs';
import { router } from 'expo-router';
import { courseSource, courseStatusLabel, courseStatusTone, formatMinutes, phaseTitle, type Course } from '@life/domain';
import { Badge, Button, Empty, Panel, ProgressBar, Row, Screen, ScreenHeader, Section, StatTile, Stats, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useCourses, useLearningSummary, useLogStudy } from '@/lib/learning';
import { makeStyles } from '@/theme';

/** The 17 courses by phase, time studied this week, and a one-tap "Log 30 min". */
export default function LearningScreen() {
  const courses = useCourses();
  const summary = useLearningSummary();
  const log = useLogStudy();
  const s = useStyles();
  const sum = summary.data;
  const list = courses.data ?? [];
  const refresh = () => void Promise.all([courses.refetch(), summary.refetch()]);

  const phases = [...new Set(list.map((c) => c.phase))].map((phase) => {
    const items = list.filter((c) => c.phase === phase);
    // In progress first, then done, then not started (as the design lists them)
    const order = { in_progress: 0, done: 1, not_started: 2 } as const;
    return { phase, name: items[0]!.phaseName, items: [...items].sort((a, b) => order[a.status] - order[b.status] || a.position - b.position) };
  });

  const current = sum?.current ? list.find((c) => c.id === sum.current!.id) : undefined;
  const open = (c: Course) => router.push({ pathname: '/course/[id]', params: { id: c.id } });

  function log30() {
    if (!current) return;
    log.mutate({ courseId: current.id, minutes: 30 }, { onError: (e) => Alert.alert('Could not log the time', e.message) });
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={courses.isRefetching || summary.isRefetching} onRefresh={refresh} />}>
      <ScreenHeader title="Learning" />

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
      ) : list.length === 0 ? (
        <Panel>
          <Empty>No courses yet. Seed the database on the dashboard: it adds the 17 courses of your plan.</Empty>
        </Panel>
      ) : (
        phases.map((p) => (
          <Section key={p.phase} title={phaseTitle(p.phase, p.name, p.items.filter((c) => c.status === 'done').length, p.items.length)}>
            <Panel list>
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
          </Section>
        ))
      )}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56 },
}));
