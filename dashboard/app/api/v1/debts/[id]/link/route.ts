import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { linkRepayment, repaymentCandidates } from "@/lib/money";

type P = { id: string };

/** Money already recorded that could be a repayment on this loan (money out, newest first). */
export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => repaymentCandidates(params.id));
/** Money already recorded paid back (part of) this loan: { transactionId, amountMinor }. No new money is recorded. */
export const POST = route<typeof schemas.debtLinkInput, never, P>({ user: true }, { body: schemas.debtLinkInput }, ({ params, body }) => linkRepayment(params.id, body, "app"));
