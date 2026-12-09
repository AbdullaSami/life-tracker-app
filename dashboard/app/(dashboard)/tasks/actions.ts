"use server";

import type { ProjectInput, ProjectPatch, TaskInput, TaskPatch, TaskStatus } from "@life/domain";
import { runAction } from "@/lib/actions";
import { createProject, createTask, deleteProject, deleteTask, updateProject, updateTask } from "@/lib/tasks";

export async function saveTaskAction(id: string | null, input: TaskInput | TaskPatch) {
  return runAction(() => (id ? updateTask(id, input) : createTask(input as TaskInput)));
}

export async function setTaskStatusAction(id: string, status: TaskStatus) {
  return runAction(() => updateTask(id, { status }));
}

export async function deleteTaskAction(id: string) {
  return runAction(() => deleteTask(id));
}

export async function saveProjectAction(id: string | null, input: ProjectInput | ProjectPatch) {
  return runAction(() => (id ? updateProject(id, input) : createProject(input as ProjectInput)));
}

export async function deleteProjectAction(id: string) {
  return runAction(() => deleteProject(id));
}
