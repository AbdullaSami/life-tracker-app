import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { findDuplicates } from "@/lib/money";

/** Before saving: saved transactions that look like the same money as this one. Reads only. */
export const POST = route({ user: true, scopes: ["read"] }, { body: schemas.duplicateCheck }, async ({ body }) => ({ items: await findDuplicates(body), nextCursor: null }));
