import "server-only";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { instapayFeeMinor, instapayFeeNote, type Transaction } from "@life/domain";
import { getDb, schema } from "@/db";
import { createTransaction, toApiTransaction } from "./transactions";
import { bankFeesCategoryId } from "./categories";
import { INSTAPAY_FEE_MERCHANT, isInstapaySent } from "./instapay";


/**
 * Record the InstaPay fee for a transfer you sent (0.1%, min 0.50, max 20.00 EGP) as its own
 * expense on the same account, so the account balance matches the bank. Bank SMS do not
 * state the fee. Does nothing for money received (`smsDirection` "in": what the message was read as,
 * even after it was turned into a transfer), other currencies, a cash account (the bank charges the bank
 * account, never your cash), when the fee is already there, or when you deleted it.
 */
export async function recordInstapayFee(tx: Transaction, smsDirection?: string | null): Promise<Transaction | null> {
  if (!tx.smsMessageId || tx.direction === "in" || smsDirection === "in" || tx.currency !== "EGP" || tx.merchant === INSTAPAY_FEE_MERCHANT) return null;
  const db = await getDb();
  const t = schema.transactions;
  const [account] = await db.select({ kind: schema.accounts.kind }).from(schema.accounts).where(eq(schema.accounts.id, tx.accountId));
  if (!account || account.kind === "cash") return null;
  const [existing] = await db.select({ id: t.id }).from(t).where(and(eq(t.smsMessageId, tx.smsMessageId), eq(t.merchant, INSTAPAY_FEE_MERCHANT)));
  if (existing) return null;
  if (await instapayFeeWasDeleted(tx.smsMessageId)) return null;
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

/** You deleted this message's InstaPay fee: it is not added again (restore it from Recently deleted). */
async function instapayFeeWasDeleted(smsMessageId: string): Promise<boolean> {
  const db = await getDb();
  const h = schema.transactionChanges;
  const [gone] = await db
    .select({ id: h.id })
    .from(h)
    .where(and(eq(h.action, "delete"), sql`${h.before}->>'smsMessageId' = ${smsMessageId}`, sql`${h.before}->>'merchant' = ${INSTAPAY_FEE_MERCHANT}`))
    .limit(1);
  return !!gone;
}

/** For the SMS pipeline: add the fee when the message is an InstaPay transfer you sent; never fails the save. */
export async function recordInstapayFeeSafely(tx: Transaction, smsBody: string, smsDirection?: string | null): Promise<void> {
  if (!isInstapaySent(smsBody, smsDirection)) return;
  try {
    await recordInstapayFee(tx, smsDirection);
  } catch (err) {
    console.error("InstaPay fee not recorded", tx.id, err);
  }
}

/**
 * Daily job: every InstaPay transfer you sent, saved from a bank SMS, gets its fee once
 * (transfers recorded before fees existed, or a fee that failed to save). A fee you deleted stays deleted.
 */
export async function backfillInstapayFees(): Promise<{ checked: number; added: number }> {
  const db = await getDb();
  const t = schema.transactions;
  const s = schema.smsMessages;
  const rows = await db
    .select({ tx: t, body: s.body, suggestion: s.suggestion })
    .from(s)
    .innerJoin(t, eq(t.id, s.transactionId))
    .where(and(inArray(s.status, ["parsed", "confirmed"]), ne(t.direction, "in"), eq(t.currency, "EGP")));
  let checked = 0;
  let added = 0;
  for (const r of rows) {
    // Money received by InstaPay has no fee, also when you turned it into a transfer from your cash
    if (!isInstapaySent(r.body, r.suggestion?.direction)) continue;
    checked++;
    if (await recordInstapayFee(toApiTransaction(r.tx), r.suggestion?.direction)) added++;
  }
  return { checked, added };
}
