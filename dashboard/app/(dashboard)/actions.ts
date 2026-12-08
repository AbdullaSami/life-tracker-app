"use server";

import { runAction } from "@/lib/actions";
import { setTaskDone } from "@/lib/tasks";

export async function setTaskDoneAction(id: string, done: boolean) {
  return runAction(() => setTaskDone(id, done));
}
