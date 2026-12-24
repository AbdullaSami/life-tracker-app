import "server-only";
import { createHmac, hkdfSync } from "node:crypto";
import { schemas as S, type StatementQuery } from "@life/domain";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";

/**
 * Short-lived download links for the app: the iPhone app and the web app open the statement in the
 * browser, which has no sign-in, so the link itself carries the request and an HMAC signature.
 * The key is derived from ENCRYPTION_KEY (no new secret to set up); a link works for LINK_MINUTES.
 */
export const LINK_MINUTES = 10;

function key(): Buffer {
  return Buffer.from(hkdfSync("sha256", Buffer.from(env.ENCRYPTION_KEY(), "base64"), Buffer.alloc(0), "statement-link-v1", 32));
}

const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url");

export function signStatementLink(query: StatementQuery, now = new Date()): { token: string; expiresAt: Date } {
  const q = S.statementQuery.parse(query);
  const expiresAt = new Date(now.getTime() + LINK_MINUTES * 60_000);
  const payload = Buffer.from(JSON.stringify({ a: q.accountId ?? null, f: q.from, t: q.to, x: q.format, e: Math.floor(expiresAt.getTime() / 1000) })).toString("base64url");
  return { token: `${payload}.${sign(payload)}`, expiresAt };
}

/** The statement a link asks for, or null when it is changed, expired or malformed. */
export function readStatementLink(token: string, now = new Date()): ReturnType<typeof S.statementQuery.parse> | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !safeEqual(sign(payload), sig)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { a: string | null; f: string; t: string; x: string; e: number };
    if (typeof p.e !== "number" || p.e * 1000 < now.getTime()) return null;
    return S.statementQuery.parse({ accountId: p.a ?? undefined, from: p.f, to: p.t, format: p.x });
  } catch {
    return null;
  }
}
