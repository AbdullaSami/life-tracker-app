import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { resolveReview } from "@/lib/sms/pipeline";

/** { "action": "confirm", "transaction"?: {...edited} } or { "action": "ignore" } */
export const POST = route<typeof schemas.reviewAction, never, { id: string }>({ user: true }, { body: schemas.reviewAction }, ({ params, body }) => resolveReview(params.id, body));
