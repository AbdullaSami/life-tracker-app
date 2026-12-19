import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteStudySession, updateStudySession } from "@/lib/learning";

type P = { id: string };

export const PATCH = route<typeof schemas.studySessionPatch, never, P>({ user: true }, { body: schemas.studySessionPatch }, ({ params, body }) => updateStudySession(params.id, body));
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteStudySession(params.id));
