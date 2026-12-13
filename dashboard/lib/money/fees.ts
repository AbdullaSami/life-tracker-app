import "server-only";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { isInstaPay } from "@life/sms-parser";
import { instapayFeeMinor, instapayFeeNote, type Transaction } from "@life/domain";
import { getDb, schema } from "@/db";
import { createTransaction, toApiTransaction } from "./transactions";

/** Merchant name on fee transactions; also how a transfer's existing fee is found. */
export const INSTAPAY_FEE_MERCHANT = "InstaPay fee";

/** The "Bank fees" expense category, created the first time it is needed. */
async function bankFeesCategoryId(): Promise<string> {
  const db = await getDb();
  const c = schema.categories;
  const [found] = await db.select({ id: c.id }).from(c).where(and(sql`lower(${c.name}) = 'bank fees'`, eq(c.kind, "expense")));
  if (found) return found.id;
  const [{ next } = { next: 0 }] = await db.select({ next: sql<number>`coalesce(max(${c.sortOrder}), 0)::int + 1` }).from(c);
  const [created] = await db.insert(c).values({ name: "Bank fees", kind: "expense", icon: "landmark", color: "#5E6B67", sortOrder: next }).returning({ id: c.id });
  return created!.id;
}

/**
 * Record the InstaPay fee for a transfer you sent (0.1%, min 0.50, max 20.00 EGP) as its own
 * expense on the same account, so the account balance matches the bank. Bank SMS do not
 * state the fee. Does nothing for money received, other currencies, or if the fee is already there.
 */
export async function recordInstapayFee(tx: Transaction): Promise<Transaction | null> {
  if (!tx.smsMessageId || tx.direction === "in" || tx.currency !== "EGP" || tx.merchant === INSTAPAY_FEE_MERCHANT) return null;
  const db = await getDb();
  const t = schema.transactions;
  const [existing] = await db.select({ id: t.id }).from(t).where(and(eq(t.smsMessageId, tx.smsMessageId), eq(t.merchant, INSTAPAY_FEE_MERCHANT)));
  if (existing) return null;
  return createTransaction(
    {
      accountId: tx.accountId,
      direction: "out",
      amountMinor: instapayFeeMinor(tx.amountMinor),
      currency: "EGP",
      categoryId: await bankFeesCategoryId(),
      merchant: INSTAPAY_FEE_MERCHANT,
      note: instapayFeeNote(tx.amountMinor),
      occurredAt: tx.occurredAt,
    },
    "sms",
    { smsMessageId: tx.smsMessageId },
  );
}

/** For the SMS pipeline: add the fee when the message is an InstaPay transfer; never fails the save. */
export async function recordInstapayFeeSafely(tx: Transaction, smsBody: string): Promise<void> {
  if (!isInstaPay(smsBody)) return;
  try {
    await recordInstapayFee(tx);
  } catch (err) {
    console.error("InstaPay fee not recorded", tx.id, err);
  }
}

/**
 * Daily job: every InstaPay transfer saved from a bank SMS gets its fee once
 * (transfers recorded before fees existed, or a fee that failed to save).
 */
export async function backfillInstapayFees(): Promise<{ checked: number; added: number }> {
  const db = await getDb();
  const t = schema.transactions;
  const s = schema.smsMessages;
  const rows = await db
    .select({ tx: t, body: s.body })
    .from(s)
    .innerJoin(t, eq(t.id, s.transactionId))
    .where(and(inArray(s.status, ["parsed", "confirmed"]), ne(t.direction, "in"), eq(t.currency, "EGP")));
  let checked = 0;
  let added = 0;
  for (const r of rows) {
    if (!isInstaPay(r.body)) continue;
    checked++;
    if (await recordInstapayFee(toApiTransaction(r.tx))) added++;
  }
  return { checked, added };
}
