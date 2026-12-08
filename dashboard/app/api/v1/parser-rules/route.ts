import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createRule, listRules } from "@/lib/sms/rules";

export const GET = route({ user: true, scopes: ["read"] }, {}, () => listRules());
export const POST = route({ user: true }, { body: schemas.parserRuleInput }, ({ body }) => createRule(body));
