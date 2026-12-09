import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { getCourse, updateCourse } from "@/lib/learning";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getCourse(params.id));
/** Status, notes, link, estimated hours and sections done. */
export const PATCH = route<typeof schemas.coursePatch, never, P>({ user: true }, { body: schemas.coursePatch }, ({ params, body }) => updateCourse(params.id, body));
