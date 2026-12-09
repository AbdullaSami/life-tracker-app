/**
 * Reminders for the iOS app: yours, plus the bill and trial alerts made from Subscriptions and bills.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReminderInput, ReminderPatch } from '@life/domain';
import { useApi } from './api';
import { dashboardKey } from './dashboard';

export const reminderKeys = {
  all: ['reminders'] as const,
  list: ['reminders', 'list'] as const,
  automatic: ['reminders', 'automatic'] as const,
};

export function useReminders() {
  const api = useApi();
  return useQuery({ queryKey: reminderKeys.list, queryFn: async () => (await api.reminders.list()).items });
}

export function useAutomaticReminders() {
  const api = useApi();
  return useQuery({ queryKey: reminderKeys.automatic, queryFn: async () => (await api.reminders.automatic()).items });
}

export function useReminder(id: string | undefined) {
  const list = useReminders();
  return { ...list, data: id ? list.data?.find((r) => r.id === id) : undefined };
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: reminderKeys.all }), qc.invalidateQueries({ queryKey: dashboardKey })]);
}

export function useSaveReminder() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ReminderInput | ReminderPatch }) => (id ? api.reminders.update(id, input) : api.reminders.create(input as ReminderInput)),
    onSettled: invalidate,
  });
}

export function useDeleteReminder() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.reminders.remove(id), onSettled: invalidate });
}
