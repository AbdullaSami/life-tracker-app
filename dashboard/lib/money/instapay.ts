import "server-only";
import { inArray } from "drizzle-orm";
import { isInstaPay } from "@life/sms-parser";
import { getDb, schema } from "@/db";

/** Merchant name on fee transactions; also how a transfer's existing fee is found. */
export const INSTAPAY_FEE_MERCHANT = "InstaPay fee";

/** A bank message about an InstaPay transfer you sent: InstaPay wording, and not read as money you received. */
export function isInstapaySent(body: string, direction?: string | null): boolean {
  return direction !== "in" && isInstaPay(body);
}

/** Of these bank messages, the ones about InstaPay transfers you sent. */
export async function instapaySentMessages(smsIds: (string | null | undefined)[]): Promise<Set<string>> {
  const ids = [...new Set(smsIds.filter((v): v is string => !!v))];
  if (!ids.length) return new Set();
  const db = await getDb();
  const s = schema.smsMessages;
  const rows = await db.select({ id: s.id, body: s.body, suggestion: s.suggestion }).from(s).where(inArray(s.id, ids));
  return new Set(rows.filter((r) => isInstapaySent(r.body, r.suggestion?.direction)).map((r) => r.id));
}
