import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createCourse, listCourses } from "@/lib/learning";

export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listCourses(), nextCursor: null }));
/** Adds a course, last in its phase. The phase has to exist. */
export const POST = route({ user: true }, { body: schemas.courseInput }, ({ body }) => createCourse(body));
