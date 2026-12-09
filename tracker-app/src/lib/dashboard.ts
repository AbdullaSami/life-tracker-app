import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Dashboard } from '@life/domain';
import { useApi } from './api';

export const dashboardKey = ['dashboard'] as const;

/** Everything the Home screen shows, in one request (cached on the device for offline use). */
export function useDashboard() {
  const api = useApi();
  return useQuery({ queryKey: dashboardKey, queryFn: () => api.dashboard() });
}

/** Tick a task on Home: updates the screen at once, rolls back if saving fails. */
export function useToggleTask() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => api.tasks.update(id, { status: done ? 'done' : 'todo' }),
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: dashboardKey });
      const before = qc.getQueryData<Dashboard>(dashboardKey);
      qc.setQueryData<Dashboard>(dashboardKey, (d) => d && { ...d, tasksToday: d.tasksToday.map((t) => (t.id === id ? { ...t, done } : t)) });
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(dashboardKey, ctx.before),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: dashboardKey }), qc.invalidateQueries({ queryKey: ['tasks'] })]),
  });
}
