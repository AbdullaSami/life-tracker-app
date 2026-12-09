import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { getMessage, updateMessage } from "@/lib/messages";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getMessage(params.id));
/** { status: "read" | "replied" | "spam" | "archived" | "new" } */
export const PATCH = route<typeof schemas.messagePatch, never, P>({ user: true }, { body: schemas.messagePatch }, ({ params, body }) => updateMessage(params.id, body));
