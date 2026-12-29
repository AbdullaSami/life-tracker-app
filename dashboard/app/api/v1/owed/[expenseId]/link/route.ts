import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { linkOwedPayback, paybackCandidates } from "@/lib/money";

type P = { expenseId: string };

/** Money already recorded that could be what came back for this expense (money in that isn't income, newest first). */
export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => paybackCandidates(params.expenseId));
/** Money already recorded paid back (part of) this expense: { transactionId, amountMinor, settle }. No new money is recorded. */
export const POST = route<typeof schemas.owedLinkInput, never, P>({ user: true }, { body: schemas.owedLinkInput }, ({ params, body }) =>
  linkOwedPayback(params.expenseId, body, "app"),
);
