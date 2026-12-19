"use server";

import type { CourseInput, CoursePatch, PhaseInput, StudySessionInput, StudySessionPatch } from "@life/domain";
import { runAction } from "@/lib/actions";
import { createCourse, createPhase, deleteCourse, deletePhase, deleteStudySession, listStudySessions, logStudy, renamePhase, updateCourse, updateStudySession } from "@/lib/learning";

export async function createCourseAction(input: CourseInput) {
  return runAction(() => createCourse(input));
}

export async function updateCourseAction(id: string, patch: CoursePatch) {
  return runAction(() => updateCourse(id, patch));
}

export async function deleteCourseAction(id: string) {
  return runAction(() => deleteCourse(id));
}

export async function createPhaseAction(input: PhaseInput) {
  return runAction(() => createPhase(input));
}

export async function renamePhaseAction(phase: number, name: string) {
  return runAction(() => renamePhase(phase, { name }));
}

export async function deletePhaseAction(phase: number) {
  return runAction(() => deletePhase(phase));
}

export async function logStudyAction(input: StudySessionInput) {
  return runAction(() => logStudy(input));
}

export async function updateStudySessionAction(id: string, patch: StudySessionPatch) {
  return runAction(() => updateStudySession(id, patch));
}

export async function courseSessionsAction(courseId: string) {
  return runAction(() => listStudySessions({ course: courseId, limit: 20 }), { revalidate: false });
}

export async function deleteStudySessionAction(id: string) {
  return runAction(() => deleteStudySession(id));
}
