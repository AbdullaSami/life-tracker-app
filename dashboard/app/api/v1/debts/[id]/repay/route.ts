import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { repayDebt } from "@/lib/money";

type P = { id: string };

/** You paid back (part of) this loan, out of an account (never counted as spending). */
export const POST = route<typeof schemas.debtMoveInput, never, P>({ user: true }, { body: schemas.debtMoveInput }, ({ params, body }) => repayDebt(params.id, body, "app"));
