"use server";

import type { ReminderInput, ReminderPatch } from "@life/domain";
import { runAction } from "@/lib/actions";
import { createReminder, deleteReminder, updateReminder } from "@/lib/reminders";

export async function saveReminderAction(id: string | null, input: ReminderInput | ReminderPatch) {
  return runAction(() => (id ? updateReminder(id, input) : createReminder(input as ReminderInput)));
}

export async function setReminderDoneAction(id: string, done: boolean) {
  return runAction(() => updateReminder(id, { done }));
}

export async function deleteReminderAction(id: string) {
  return runAction(() => deleteReminder(id));
}
