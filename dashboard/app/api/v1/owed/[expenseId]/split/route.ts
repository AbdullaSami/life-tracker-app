import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { setSplit } from "@/lib/money";

type P = { expenseId: string };

/** Split the bill between people, you included: each other person's name and share. Your share is what is left. */
export const PUT = route<typeof schemas.splitInput, never, P>({ user: true }, { body: schemas.splitInput }, ({ params, body }) => setSplit(params.expenseId, body));
