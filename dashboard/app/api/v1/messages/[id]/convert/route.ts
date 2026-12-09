import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { convertMessage } from "@/lib/messages";

const body = schemas.convertMessageInput.partial();

/** Turn a message into a project with a first task. Every field is optional: defaults to the project type and "Reply to <first name>". */
export const POST = route<typeof body, never, { id: string }>({ user: true }, { body }, ({ params, body }) => convertMessage(params.id, body));
