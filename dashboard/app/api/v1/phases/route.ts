import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createPhase, listPhases } from "@/lib/learning";

export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listPhases(), nextCursor: null }));
/** A phase of the learning plan. Without a number it takes the next one. */
export const POST = route({ user: true }, { body: schemas.phaseInput }, ({ body }) => createPhase(body));
