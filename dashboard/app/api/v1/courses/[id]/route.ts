import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteCourse, getCourse, updateCourse } from "@/lib/learning";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getCourse(params.id));
/** Title, provider, platform, phase, status, notes, link, estimated hours and sections done. */
export const PATCH = route<typeof schemas.coursePatch, never, P>({ user: true }, { body: schemas.coursePatch }, ({ params, body }) => updateCourse(params.id, body));
/** Deletes the course and the study time logged on it. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteCourse(params.id));
