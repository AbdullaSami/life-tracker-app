import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { signStatementLink } from "@/lib/statement";

/** A link to the statement file that works without signing in for a few minutes (the app opens it in the browser). */
export const POST = route({ user: true, scopes: ["read"] }, { body: schemas.statementQuery }, async ({ req, body }) => {
  const { token, expiresAt } = signStatementLink(body);
  const url = new URL(`/api/v1/public/statement?t=${encodeURIComponent(token)}`, req.url);
  return { url: url.toString(), expiresAt: expiresAt.toISOString() };
});
