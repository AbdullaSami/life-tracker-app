/**
 * Work days for the iOS app: a month per job, and marking a day.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dayState, type IsoDate, type WorkDayStatus, type WorkMonth } from '@life/domain';
import { useApi } from './api';
import { dashboardKey } from './dashboard';

export const workKeys = {
  all: ['work'] as const,
  month: (month: string) => ['work', 'month', month] as const,
};

/** month "2026-12" */
export function useWorkMonth(month: string) {
  const api = useApi();
  return useQuery({ queryKey: workKeys.month(month), queryFn: () => api.work.month(month) });
}

/** Mark a day (null: back to the schedule). The calendar changes at once; the totals follow from the server. */
export function useSetWorkDay(month: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ jobId, day, status, note }: { jobId: string; day: IsoDate; status: WorkDayStatus | null; note?: string | null }) => api.work.setDay(day, { jobId, status, note }),
    onMutate: async ({ jobId, day, status }) => {
      const key = workKeys.month(month);
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<WorkMonth>(key);
      qc.setQueryData<WorkMonth>(key, (m) =>
        m && {
          ...m,
          jobs: m.jobs.map((j) => {
            if (j.job.id !== jobId) return j;
            const days = { ...j.days };
            const state = status ?? dayState(day, m.today, j.job.schedule?.days, undefined);
            if (state) days[day] = state;
            else delete days[day];
            const marked = status ? [...new Set([...j.marked, day])] : j.marked.filter((d) => d !== day);
            return { ...j, days, marked };
          }),
        },
      );
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(workKeys.month(month), ctx.before),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: workKeys.all }), qc.invalidateQueries({ queryKey: dashboardKey })]),
  });
}

export function useJobs() {
  const api = useApi();
  return useQuery({ queryKey: ['work', 'jobs'], queryFn: async () => (await api.jobs.list()).items });
}
