import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteRule, updateRule } from "@/lib/sms/rules";

type P = { id: string };

export const PATCH = route<typeof schemas.parserRulePatch, never, P>({ user: true }, { body: schemas.parserRulePatch }, ({ params, body }) => updateRule(params.id, body));
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteRule(params.id));
