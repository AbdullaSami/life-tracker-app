/**
 * Learning for the iOS app: courses, study time and the weekly summary.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Course, CoursePatch, StudySessionInput } from '@life/domain';
import { useApi } from './api';
import { dashboardKey } from './dashboard';

export const learningKeys = {
  all: ['learning'] as const,
  courses: ['learning', 'courses'] as const,
  summary: ['learning', 'summary'] as const,
  sessions: (courseId: string) => ['learning', 'sessions', courseId] as const,
};

export function useCourses() {
  const api = useApi();
  return useQuery({ queryKey: learningKeys.courses, queryFn: async () => (await api.courses.list()).items });
}

export function useLearningSummary() {
  const api = useApi();
  return useQuery({ queryKey: learningKeys.summary, queryFn: () => api.courses.summary() });
}

export function useCourse(id: string | undefined) {
  const list = useCourses();
  return { ...list, data: id ? list.data?.find((c) => c.id === id) : undefined };
}

export function useStudySessions(courseId: string | undefined) {
  const api = useApi();
  return useQuery({ queryKey: learningKeys.sessions(courseId ?? ''), enabled: !!courseId, queryFn: async () => (await api.studySessions.list({ course: courseId, limit: 20 })).items });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: learningKeys.all }), qc.invalidateQueries({ queryKey: dashboardKey })]);
}

/** "Log 30 min": adds the time to the course, and to this week's total at once. */
export function useLogStudy() {
  const api = useApi();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: StudySessionInput) => api.studySessions.log(input),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: learningKeys.courses });
      qc.setQueryData<Course[]>(learningKeys.courses, (cs) =>
        cs?.map((c) => (c.id === input.courseId ? { ...c, minutesLogged: c.minutesLogged + input.minutes, status: c.status === 'not_started' ? 'in_progress' : c.status } : c)),
      );
    },
    onSettled: invalidate,
  });
}

export function useUpdateCourse() {
  const api = useApi();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: CoursePatch }) => api.courses.update(id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: learningKeys.courses });
      const before = qc.getQueryData<Course[]>(learningKeys.courses);
      qc.setQueryData<Course[]>(learningKeys.courses, (cs) => cs?.map((c) => (c.id === id ? ({ ...c, ...patch } as Course) : c)));
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(learningKeys.courses, ctx.before),
    onSettled: invalidate,
  });
}

export function useDeleteStudySession() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.studySessions.remove(id), onSettled: invalidate });
}
