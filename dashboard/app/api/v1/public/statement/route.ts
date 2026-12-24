import { connection } from "next/server";
import { z } from "zod";
import { HttpError, route } from "@/lib/api";
import { readStatementLink, statementResponse } from "@/lib/statement";

/** Opens a statement from a signed link made by POST /api/v1/statements/link. No sign-in: the link is the secret. */
export const GET = route({ public: true }, { query: z.object({ t: z.string().min(10).max(1000) }) }, async ({ query }) => {
  await connection(); // the file depends on the database: never prerender
  const q = readStatementLink(query.t);
  if (!q) throw new HttpError(410, "link_expired", "This statement link has expired. Make a new one from the app.");
  return statementResponse(q, { inline: true });
});
