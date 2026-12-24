import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { statementResponse } from "@/lib/statement";

/** Account statement as PDF or Excel: ?accountId=&from=YYYY-MM-DD&to=YYYY-MM-DD&format=pdf|xlsx (no accountId = all accounts). */
export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.statementQuery }, async ({ query }) => statementResponse(query));
