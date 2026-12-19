import { beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createCourse, createPhase, deleteCourse, deletePhase, listCourses, listPhases, listStudySessions, logStudy, renamePhase, updateCourse, updateStudySession } from "./learning";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
});

describe("phases and courses", () => {
  it("adds a phase before it has a course, then courses in it", async () => {
    const p1 = await createPhase({ name: "CS foundations" });
    const p2 = await createPhase({ name: "Craft" });
    expect([p1.phase, p2.phase]).toEqual([1, 2]);
    expect(await listPhases()).toEqual([
      { phase: 1, name: "CS foundations", courseCount: 0 },
      { phase: 2, name: "Craft", courseCount: 0 },
    ]);

    const a = await createCourse({ phase: 1, title: "Discrete Mathematics", platform: "Coursera", hours: 116 });
    const b = await createCourse({ phase: 1, title: "Big O" });
    expect([a.position, b.position]).toEqual([1, 2]);
    expect(a.phaseName).toBe("CS foundations");
    await expect(createCourse({ phase: 9, title: "Nowhere" })).rejects.toThrow(/does not exist/);
    await expect(createPhase({ name: "Again", phase: 1 })).rejects.toThrow(/already exists/);
  });

  it("renames a phase and moves a course to another", async () => {
    await renamePhase(1, { name: "Foundations" });
    const [first] = await listCourses();
    expect(first!.phaseName).toBe("Foundations");
    const moved = await updateCourse(first!.id, { title: "Discrete Maths", phase: 2, provider: "UC San Diego" });
    expect(moved).toMatchObject({ title: "Discrete Maths", phase: 2, phaseName: "Craft", position: 1, provider: "UC San Diego" });
    await expect(updateCourse(first!.id, { phase: 7 })).rejects.toThrow(/does not exist/);
  });

  it("fixes and removes study time", async () => {
    const [course] = await listCourses();
    const s = await logStudy({ courseId: course!.id, minutes: 30, studiedOn: "2026-12-08" });
    const fixed = await updateStudySession(s.id, { minutes: 45, note: "arrays" });
    expect(fixed).toMatchObject({ minutes: 45, note: "arrays", studiedOn: "2026-12-08" });
    expect((await listCourses()).find((c) => c.id === course!.id)!.minutesLogged).toBe(45);
  });

  it("deletes a course with its study time, and a phase with its courses", async () => {
    const [course] = await listCourses();
    await deleteCourse(course!.id);
    expect(await listStudySessions({ course: course!.id })).toHaveLength(0);
    await expect(deleteCourse(course!.id)).rejects.toThrow(/not found/i);

    await deletePhase(2);
    expect((await listPhases()).map((p) => p.phase)).toEqual([1]);
    expect(await listCourses()).toHaveLength(0);
  });
});
