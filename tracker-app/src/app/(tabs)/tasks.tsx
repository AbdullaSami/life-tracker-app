import { useState } from 'react';
import { Pressable, RefreshControl } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { router } from 'expo-router';
import { groupTasks, projectAreaLabel, projectAreas, taskMeta, todayIn, type Project, type Task } from '@life/domain';
import { Empty, Icon, ListRow, Panel, Row, Screen, ScreenHeader, Section, Segmented, TaskRow, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { phoneTz, useProjects, useSaveProject, useSetTaskDone, useTasks } from '@/lib/tasks';
import { useTheme } from '@/theme';

type View = 'today' | 'upcoming' | 'projects';

/** Tasks due today and overdue, what is coming up, and your projects. */
export default function TasksScreen() {
  const [view, setView] = useState<View>('today');
  const [projectId, setProjectId] = useState<string | null>(null);
  const tasks = useTasks();
  const projects = useProjects();
  const setDone = useSetTaskDone();
  const saveProject = useSaveProject();
  const { colors } = useTheme();
  const today = todayIn(phoneTz);

  const all = projects.data ?? [];
  const open = all.filter((p) => p.status === 'active' || p.status === 'on_hold');
  const name = (id: string | null) => (id ? (all.find((p) => p.id === id)?.name ?? null) : null);
  const project = all.find((p) => p.id === projectId) ?? null;
  const shown = (tasks.data ?? []).filter((t) => !projectId || t.projectId === projectId);
  const g = groupTasks(shown, today, phoneTz);
  const refreshing = tasks.isRefetching || projects.isRefetching;
  const refresh = () => void Promise.all([tasks.refetch(), projects.refetch()]);

  const row = (t: Task, overdue = false) => (
    <TaskRow
      key={t.id}
      title={t.title}
      meta={taskMeta(t, name(t.projectId), today, phoneTz)}
      done={t.status === 'done'}
      overdue={overdue}
      onToggle={(done) => setDone.mutate({ id: t.id, done }, { onError: (e) => Alert.alert('Could not save', e.message) })}
      onPress={() => router.push({ pathname: '/task/new', params: { id: t.id } })}
    />
  );

  function pickProject() {
    const options = ['All projects', ...open.map((p) => p.name), 'New project…', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Show tasks for', options, cancelButtonIndex: options.length - 1, tintColor: colors.nile }, (i) => {
      if (i === 0) setProjectId(null);
      else if (i <= open.length) setProjectId(open[i - 1]!.id);
      else if (i === open.length + 1) newProject();
    });
  }

  function newProject() {
    Alert.prompt('New project', 'Name it, then choose its area.', (value) => {
      const projectName = value?.trim();
      if (!projectName) return;
      const areas = [...projectAreas.map((a) => projectAreaLabel[a]), 'Cancel'];
      ActionSheetIOS.showActionSheetWithOptions({ title: projectName, options: areas, cancelButtonIndex: areas.length - 1, tintColor: colors.nile }, (i) => {
        const area = projectAreas[i];
        if (!area) return;
        saveProject.mutate(
          { input: { name: projectName, area } },
          { onSuccess: (p) => setProjectId(p.id), onError: (e) => Alert.alert('Could not add the project', e.message) },
        );
      });
    });
  }

  function openProject(p: Project) {
    setProjectId(p.id);
    const mine = (tasks.data ?? []).filter((t) => t.projectId === p.id);
    const pg = groupTasks(mine, today, phoneTz);
    setView(pg.overdue.length || pg.today.length ? 'today' : 'upcoming');
  }

  const doneToday = g.done.filter((t) => t.completedAt && todayIn(phoneTz, new Date(t.completedAt)) === today);

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <ScreenHeader
        title="Tasks"
        right={
          <Pressable onPress={pickProject} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Project: ${project?.name ?? 'All projects'}. Change`}>
            <Row gap={4}>
              <Text variant="bodyMedium" tone="nile" numberOfLines={1} style={{ maxWidth: 180 }}>
                {project?.name ?? 'All projects'}
              </Text>
              <Icon name="chevron-right" size={16} color="nile" />
            </Row>
          </Pressable>
        }
      />

      <Segmented
        label="Show"
        value={view}
        onChange={setView}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'upcoming', label: 'Upcoming' },
          { value: 'projects', label: 'Projects' },
        ]}
      />

      {!tasks.data ? (
        <QueryState error={tasks.error} onRetry={() => tasks.refetch()} />
      ) : view === 'today' ? (
        g.overdue.length + g.today.length + doneToday.length === 0 ? (
          <Panel>
            <Empty>{'Nothing due today.\nTap + to add a task.'}</Empty>
          </Panel>
        ) : (
          <>
            {g.overdue.length ? (
              <Section title="Overdue">
                <Panel list>{g.overdue.map((t) => row(t, true))}</Panel>
              </Section>
            ) : null}
            {g.today.length || doneToday.length ? (
              <Section title="Today">
                <Panel list>{[...g.today, ...doneToday].map((t) => row(t))}</Panel>
              </Section>
            ) : null}
          </>
        )
      ) : view === 'upcoming' ? (
        g.upcoming.length + g.someday.length === 0 ? (
          <Panel>
            <Empty>Nothing coming up.</Empty>
          </Panel>
        ) : (
          <>
            {g.upcoming.length ? (
              <Section title="Coming up">
                <Panel list>{g.upcoming.map((t) => row(t))}</Panel>
              </Section>
            ) : null}
            {g.someday.length ? (
              <Section title="No date">
                <Panel list>{g.someday.map((t) => row(t))}</Panel>
              </Section>
            ) : null}
          </>
        )
      ) : (
        <Section title="Projects">
          <Panel list>
            <ListRow label="All" value={`${(tasks.data ?? []).filter((t) => t.status !== 'done').length} open`} onPress={() => {
                setProjectId(null);
                setView('today');
              }} />
            {open.map((p) => (
              <ListRow key={p.id} label={p.name} value={p.openTaskCount ? `${p.openTaskCount} open` : 'Nothing open'} onPress={() => openProject(p)} />
            ))}
            <ListRow icon="plus" label="New project" onPress={newProject} />
          </Panel>
        </Section>
      )}
    </Screen>
  );
}
