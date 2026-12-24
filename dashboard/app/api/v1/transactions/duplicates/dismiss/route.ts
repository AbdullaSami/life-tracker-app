import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { dismissDuplicatePair } from "@/lib/money";

/** "Not a duplicate": stop flagging this pair. */
export const POST = route({ user: true }, { body: schemas.duplicateDismiss }, ({ body }) => dismissDuplicatePair(body));
