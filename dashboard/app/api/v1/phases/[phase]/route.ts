import { schemas } from "@life/domain";
import { badRequest, route } from "@/lib/api";
import { deletePhase, renamePhase } from "@/lib/learning";

type P = { phase: string };
const num = (p: P) => {
  const n = Number(p.phase);
  if (!Number.isInteger(n)) throw badRequest("Phase must be a number");
  return n;
};

export const PATCH = route<typeof schemas.phasePatch, never, P>({ user: true }, { body: schemas.phasePatch }, ({ params, body }) => renamePhase(num(params), body));
/** Deletes the phase, its courses and their study time. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deletePhase(num(params)));
