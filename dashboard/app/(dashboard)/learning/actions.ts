"use server";

import type { CoursePatch, StudySessionInput } from "@life/domain";
import { runAction } from "@/lib/actions";
import { deleteStudySession, listStudySessions, logStudy, updateCourse } from "@/lib/learning";

export async function updateCourseAction(id: string, patch: CoursePatch) {
  return runAction(() => updateCourse(id, patch));
}

export async function logStudyAction(input: StudySessionInput) {
  return runAction(() => logStudy(input));
}

export async function courseSessionsAction(courseId: string) {
  return runAction(() => listStudySessions({ course: courseId, limit: 20 }), { revalidate: false });
}

export async function deleteStudySessionAction(id: string) {
  return runAction(() => deleteStudySession(id));
}
