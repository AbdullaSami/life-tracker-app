import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { listStudySessions, logStudy } from "@/lib/learning";

export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.studySessionQuery }, async ({ query }) => ({ items: await listStudySessions(query), nextCursor: null }));
/** Log study time; studiedOn defaults to today. A course not started moves to in progress. */
export const POST = route({ user: true }, { body: schemas.studySessionInput }, ({ body }) => logStudy(body));
