/**
 * Tasks and projects for the iOS app (TanStack Query, cached on the device for offline use).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mergeOrder, type Collection, type CollectInput, type CollectionInput, type CollectionPatch, type Milestone, type MilestoneInput, type MilestonePatch, type ProjectInput, type ProjectOrderInput, type ProjectPatch, type Task, type TaskInput, type TaskPatch } from '@life/domain';
import { useApi } from './api';
import { dashboardKey } from './dashboard';
import { moneyKeys } from './money';

export const taskKeys = {
  all: ['tasks'] as const,
  list: ['tasks', 'list'] as const,
  projects: ['tasks', 'projects'] as const,
  milestones: (projectId: string) => ['tasks', 'milestones', projectId] as const,
  collections: (projectId: string) => ['tasks', 'collections', projectId] as const,
  openCollections: ['tasks', 'collections', 'open'] as const,
};

/** Phone timezone: tasks are due "today" where you are. */
export const phoneTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Open tasks plus those done in the last 7 days. */
export function useTasks() {
  const api = useApi();
  return useQuery({ queryKey: taskKeys.list, queryFn: async () => (await api.tasks.list()).items });
}

export function useProjects() {
  const api = useApi();
  return useQuery({ queryKey: taskKeys.projects, queryFn: async () => (await api.projects.list()).items });
}

export function useTask(id: string | undefined) {
  const list = useTasks();
  return { ...list, data: id ? list.data?.find((t) => t.id === id) : undefined };
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: taskKeys.all }), qc.invalidateQueries({ queryKey: dashboardKey })]);
}

/** Tick a task done or back: the list updates at once and rolls back if saving fails. */
export function useSetTaskDone() {
  const api = useApi();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => api.tasks.update(id, { status: done ? 'done' : 'todo' }),
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: taskKeys.list });
      const before = qc.getQueryData<Task[]>(taskKeys.list);
      qc.setQueryData<Task[]>(taskKeys.list, (ts) =>
        ts?.map((t) => (t.id === id ? { ...t, status: done ? 'done' : 'todo', completedAt: done ? new Date().toISOString() : null } : t)),
      );
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(taskKeys.list, ctx.before),
    onSettled: invalidate,
  });
}

export function useSaveTask() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: TaskInput | TaskPatch }) => (id ? api.tasks.update(id, input) : api.tasks.create(input as TaskInput)),
    onSettled: invalidate,
  });
}

export function useDeleteTask() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.tasks.remove(id), onSettled: invalidate });
}

export function useSaveProject() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ProjectInput | ProjectPatch }) => (id ? api.projects.update(id, input) : api.projects.create(input as ProjectInput)),
    onSettled: invalidate,
  });
}

export function useProject(id: string | undefined) {
  const list = useProjects();
  return { ...list, data: id ? list.data?.find((p) => p.id === id) : undefined };
}

export function useMilestones(projectId: string) {
  const api = useApi();
  return useQuery({ queryKey: taskKeys.milestones(projectId), enabled: !!projectId, queryFn: async () => (await api.projects.milestones(projectId)).items });
}

export function useCollections(projectId: string) {
  const api = useApi();
  return useQuery({ queryKey: taskKeys.collections(projectId), queryFn: async () => (await api.projects.collections(projectId)).items });
}

/** Payments still to collect, across projects: to mark an incoming bank message as one of them. */
export function useOpenCollections() {
  const api = useApi();
  return useQuery({ queryKey: taskKeys.openCollections, queryFn: async () => (await api.collections.list(true)).items });
}

export function useSaveMilestone(projectId: string) {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: MilestoneInput | MilestonePatch }) =>
      id ? api.milestones.update(id, input as MilestonePatch) : api.projects.addMilestone(projectId, input as MilestoneInput),
    onSettled: invalidate,
  });
}

export function useAddCollection(projectId: string) {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: CollectionInput) => api.projects.addCollection(projectId, input), onSettled: invalidate });
}

/** The money arrived: income in the chosen account. Balances and the money lists refresh too. */
export function useCollect() {
  const api = useApi();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CollectInput }) => api.collections.collect(id, input),
    onSettled: () => Promise.all([invalidate(), qc.invalidateQueries({ queryKey: moneyKeys.all })]),
  });
}

export function useDeleteMilestone() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.milestones.remove(id), onSettled: invalidate });
}

export function useUpdateCollection() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, input }: { id: string; input: CollectionPatch }) => api.collections.update(id, input), onSettled: invalidate });
}

export function useDeleteCollection() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.collections.remove(id), onSettled: invalidate });
}

/** Deletes the project; its tasks stay, without a project. */
export function useDeleteProject() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.projects.remove(id), onSettled: invalidate });
}

/** The client's read-only link: turn it on (or replace it), or off. The project comes back with its shareToken. */
export function useShareProject() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, on }: { id: string; on: boolean }) => (on ? api.projects.share(id) : api.projects.unshare(id).then(() => null)), onSettled: invalidate });
}

/**
 * Your drag and drop order of a project's tasks, milestones or payments. The list moves at once and goes back if saving fails;
 * the invoice lists payments and milestones in this order.
 */
export function useReorder(projectId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: ProjectOrderInput) => api.projects.reorder(projectId, input),
    onMutate: async ({ kind, ids }) => {
      const key = kind === 'tasks' ? taskKeys.list : kind === 'milestones' ? taskKeys.milestones(projectId) : taskKeys.collections(projectId);
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<(Task | Milestone | Collection)[]>(key);
      if (kind === 'tasks') {
        const place = new Map(ids.map((id, i) => [id, i]));
        qc.setQueryData<Task[]>(key, (ts) => ts?.map((t) => (place.has(t.id) ? { ...t, sortOrder: place.get(t.id)! } : t)));
      } else {
        qc.setQueryData<(Milestone | Collection)[]>(key, (list) => {
          if (!list) return list;
          const byId = new Map(list.map((x) => [x.id, x]));
          return mergeOrder(list.map((x) => x.id), ids).map((id, i) => ({ ...byId.get(id)!, sortOrder: i }));
        });
      }
      return { key, before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(ctx.key, ctx.before),
    onSettled: invalidate,
  });
}
