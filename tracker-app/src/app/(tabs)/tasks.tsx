import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { router } from 'expo-router';
import { bySortOrder, formatMoney, groupTasks, projectAreaLabel, projectAreas, taskMeta, todayIn, type Task } from '@life/domain';
import { Empty, ListRow, Panel, Screen, ScreenHeader, Section, Segmented, TaskRow } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { phoneTz, useProjects, useSaveProject, useSetTaskDone, useTasks } from '@/lib/tasks';
import { useTheme } from '@/theme';

type View = 'today' | 'upcoming' | 'projects';

/** Daily tasks (due today and overdue, coming up) kept apart from your projects with their milestones and payments. */
export default function TasksScreen() {
  const [view, setView] = useState<View>('today');
  const tasks = useTasks();
  const projects = useProjects();
  const setDone = useSetTaskDone();
  const saveProject = useSaveProject();
  const { colors } = useTheme();
  const today = todayIn(phoneTz);

  const all = projects.data ?? [];
  const open = all.filter((p) => p.status === 'active' || p.status === 'on_hold');
  const daily = (tasks.data ?? []).filter((t) => !t.projectId);
  // Project by project, each in your order
  const rank = new Map(all.map((p, i) => [p.id, i]));
  const projectTasks = (tasks.data ?? [])
    .filter((t) => t.projectId && t.status !== 'done')
    .sort((a, b) => (rank.get(a.projectId!) ?? all.length) - (rank.get(b.projectId!) ?? all.length) || bySortOrder(a, b));
  const g = groupTasks(daily, today, phoneTz);
  const refreshing = tasks.isRefetching || projects.isRefetching;
  const refresh = () => void Promise.all([tasks.refetch(), projects.refetch()]);

  const row = (t: Task, overdue = false) => (
    <TaskRow
      key={t.id}
      title={t.title}
      meta={taskMeta(t, null, today, phoneTz).replace(/^No project · ?/, '')}
      done={t.status === 'done'}
      overdue={overdue}
      phone={t.ctaPhone}
      phoneLabel={t.ctaLabel}
      onToggle={(done) => setDone.mutate({ id: t.id, done }, { onError: (e) => Alert.alert('Could not save', e.message) })}
      onPress={() => router.push({ pathname: '/task/new', params: { id: t.id } })}
    />
  );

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
          { onSuccess: (p) => router.push({ pathname: '/project/[id]', params: { id: p.id } }), onError: (e) => Alert.alert('Could not add the project', e.message) },
        );
      });
    });
  }

  const doneToday = g.done.filter((t) => t.completedAt && todayIn(phoneTz, new Date(t.completedAt)) === today);

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <ScreenHeader title="Tasks" />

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
        <>
          <Section title="Projects">
            <Panel list>
              {open.map((p) => {
                const bits = [
                  p.incomeMinor ? `${formatMoney(p.collectedMinor, p.currency)} of ${formatMoney(p.incomeMinor, p.currency)}` : '',
                  p.milestoneCount ? `${p.milestonesDone}/${p.milestoneCount} milestones` : '',
                  p.openTaskCount ? `${p.openTaskCount} open` : 'Nothing open',
                ].filter(Boolean);
                return <ListRow key={p.id} label={p.name} value={bits.join(' · ')} onPress={() => router.push({ pathname: '/project/[id]', params: { id: p.id } })} />;
              })}
              <ListRow icon="plus" label="New project" onPress={newProject} />
            </Panel>
          </Section>
          {projectTasks.length ? (
            <Section title="Project tasks">
              <Panel list>
                {projectTasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    title={t.title}
                    meta={taskMeta(t, all.find((p) => p.id === t.projectId)?.name ?? null, today, phoneTz)}
                    phone={t.ctaPhone}
                    phoneLabel={t.ctaLabel}
                    onToggle={(done) => setDone.mutate({ id: t.id, done }, { onError: (e) => Alert.alert('Could not save', e.message) })}
                    onPress={() => router.push({ pathname: '/task/new', params: { id: t.id } })}
                  />
                ))}
              </Panel>
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  );
}
