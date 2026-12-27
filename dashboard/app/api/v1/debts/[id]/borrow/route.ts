import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { borrowMore } from "@/lib/money";

type P = { id: string };

/** More money borrowed on this loan, into an account. */
export const POST = route<typeof schemas.debtMoveInput, never, P>({ user: true }, { body: schemas.debtMoveInput }, ({ params, body }) => borrowMore(params.id, body, "app"));
