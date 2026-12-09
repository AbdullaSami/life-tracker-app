import "server-only";
import { env } from "@/lib/env";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Cloudflare Turnstile: is the token from the contact form genuine?
 * Returns "ok", "failed" (a bot, or an expired token) or "unavailable" (Cloudflare did not answer).
 * Testing: the secret 1x0000000000000000000000000000000AA always passes.
 */
export async function verifyTurnstile(token: string, ip: string | null): Promise<"ok" | "failed" | "unavailable"> {
  const form = new FormData();
  form.set("secret", env.TURNSTILE_SECRET_KEY());
  form.set("response", token);
  if (ip) form.set("remoteip", ip);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return "unavailable";
    const json = (await res.json()) as { success?: boolean };
    return json.success ? "ok" : "failed";
  } catch {
    return "unavailable";
  }
}
