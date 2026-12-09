"use server";

import type { IsoDate, JobInput, JobPatch, WorkDayInput } from "@life/domain";
import { runAction } from "@/lib/actions";
import { createJob, setWorkDay, updateJob } from "@/lib/work";

export async function setWorkDayAction(day: IsoDate, input: WorkDayInput) {
  return runAction(() => setWorkDay(day, input));
}

export async function saveJobAction(id: string | null, input: JobInput | JobPatch) {
  return runAction(() => (id ? updateJob(id, input) : createJob(input as JobInput)));
}
