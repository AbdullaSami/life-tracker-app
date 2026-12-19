import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { collect } from "@/lib/collections";

type P = { id: string };

/** The money arrived: income in the chosen account, or link a transaction you already have (an SMS). */
export const POST = route<typeof schemas.collectInput, never, P>({ user: true }, { body: schemas.collectInput }, ({ params, body }) => collect(params.id, body));
