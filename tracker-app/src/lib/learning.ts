/**
 * Learning for the iOS app: courses, study time and the weekly summary.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Course, CourseInput, CoursePatch, StudySessionInput, StudySessionPatch } from '@life/domain';
import { useApi } from './api';
import { dashboardKey } from './dashboard';

export const learningKeys = {
  all: ['learning'] as const,
  courses: ['learning', 'courses'] as const,
  phases: ['learning', 'phases'] as const,
  summary: ['learning', 'summary'] as const,
  sessions: (courseId: string) => ['learning', 'sessions', courseId] as const,
};

export function useCourses() {
  const api = useApi();
  return useQuery({ queryKey: learningKeys.courses, queryFn: async () => (await api.courses.list()).items });
}

export function usePhases() {
  const api = useApi();
  return useQuery({ queryKey: learningKeys.phases, queryFn: async () => (await api.phases.list()).items });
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

export function useCreateCourse() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: CourseInput) => api.courses.create(input), onSettled: invalidate });
}

/** Deletes the course and the study time logged on it. */
export function useDeleteCourse() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.courses.remove(id), onSettled: invalidate });
}

export function useCreatePhase() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (name: string) => api.phases.create({ name }), onSettled: invalidate });
}

export function useRenamePhase() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ phase, name }: { phase: number; name: string }) => api.phases.rename(phase, { name }), onSettled: invalidate });
}

/** Deletes the phase, its courses and their study time. */
export function useDeletePhase() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (phase: number) => api.phases.remove(phase), onSettled: invalidate });
}

export function useUpdateStudySession() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, patch }: { id: string; patch: StudySessionPatch }) => api.studySessions.update(id, patch), onSettled: invalidate });
}
