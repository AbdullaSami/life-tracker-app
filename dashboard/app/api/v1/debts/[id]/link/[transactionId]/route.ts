import { route } from "@/lib/api";
import { unlinkRepayment } from "@/lib/money";

type P = { id: string; transactionId: string };

/** That money did not pay back this loan: it stays recorded, as an ordinary expense again. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => unlinkRepayment(params.id, params.transactionId, "app"));
