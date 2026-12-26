import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { dedupeKey, guessFromSms, normalizeBody, normalizeSender, testRule } from "@life/sms-parser";
import {
  formatMoney,
  isOwnBankAtm,
  schemas as S,
  type Account,
  type List,
  type ReviewAction,
  type SmsIngestInput,
  type SmsIngestResult,
  type SmsMessage,
  type TransactionInput,
} from "@life/domain";
import { getDb, schema } from "@/db";
import type { SmsSuggestion } from "@/db/schema";
import { badRequest, notFound } from "@/lib/api";
import { sha256 } from "@/lib/crypto";
import { bankForSender, listBanks } from "@/lib/banks";
import { anchorBalance, budgetAlertsFor, createTransaction, guessCategory, isInstapaySent, listAccounts, recordInstapayFeeSafely } from "@/lib/money";
import { sendPush } from "@/lib/push";
import { matchTransactionSafely } from "@/lib/subscriptions";

const sms = schema.smsMessages;
type SmsRow = typeof sms.$inferSelect;
type Bank = Awaited<ReturnType<typeof listBanks>>[number];

/** Treat the same text from the same sender within this window as one message. */
const DUPLICATE_WINDOW_MS = 15 * 60 * 1000;

type Outcome =
  | { status: "parsed"; ruleId: string; tx: TransactionInput; suggestion: SmsSuggestion; anchorBalanceMinor?: number }
  | { status: "ignored"; ruleId: string | null; drop: true }
  | { status: "needs_review"; ruleId: string | null; suggestion: SmsSuggestion };

/** Account for a message: matching card or account digits at that bank, else the bank's only account in that currency. */
export function resolveAccount(accounts: Account[], bankId: string, last4?: string, currency?: string): Account | undefined {
  const ofBank = accounts.filter((a) => a.bankId === bankId && !a.archived);
  if (last4) {
    // Card messages carry the card's digits, transfer messages the account's.
    const byDigits = ofBank.filter((a) => a.last4 === last4 || a.cardLast4 === last4);
    return byDigits.find((a) => !currency || a.currency === currency) ?? byDigits[0];
  }
  const sameCurrency = ofBank.filter((a) => !currency || a.currency === currency);
  return sameCurrency.length === 1 ? sameCurrency[0] : ofBank.length === 1 ? ofBank[0] : undefined;
}

/** Decide what to do with a message: run the bank's rules in priority order, else make a best guess. */
async function classify(body: string, bank: Bank | null, accounts: Account[]): Promise<Outcome> {
  if (!bank) {
    const guess = guessFromSms(body);
    // Not a bank sender: keep it only if it looks like a transaction (an amount and in/out wording).
    if (guess.isOtp || !guess.amountMinor || !guess.direction) return { status: "ignored", ruleId: null, drop: true };
    return { status: "needs_review", ruleId: null, suggestion: await withCategory({ ...stripGuess(guess), from: "guess", reason: "This sender is not linked to a bank" }) };
  }

  const db = await getDb();
  const rules = await db
    .select()
    .from(schema.parserRules)
    .where(and(eq(schema.parserRules.bankId, bank.id), eq(schema.parserRules.enabled, true)))
    .orderBy(asc(schema.parserRules.priority), asc(schema.parserRules.createdAt));

  for (const rule of rules) {
    const result = testRule(rule.pattern, body);
    if (!result.matched) continue;
    await db.update(schema.parserRules).set({ matchCount: sql`${schema.parserRules.matchCount} + 1` }).where(eq(schema.parserRules.id, rule.id));
    if (rule.action === "ignore") return { status: "ignored", ruleId: rule.id, drop: true };

    const f = result.fields;
    const account = resolveAccount(accounts, bank.id, f.last4, f.currency);
    const withdrawal = rule.action === "withdrawal";
    // A cash withdrawal moves money from the bank account to your cash account of the same currency.
    const cash = withdrawal ? accounts.find((a) => a.kind === "cash" && !a.archived && (!account || a.currency === account.currency)) : undefined;
    // The message names the ATM: another bank's ATM costs a 5 EGP fee (none when it names no ATM)
    const atmFee = withdrawal && (f.currency ?? account?.currency ?? "EGP") === "EGP" && isOwnBankAtm(f.merchant, bank) === false;
    const suggestion = await withCategory({
      direction: rule.action === "withdrawal" ? "transfer" : rule.action,
      amountMinor: f.amountMinor,
      currency: f.currency ?? account?.currency,
      merchant: f.merchant,
      last4: f.last4,
      balanceMinor: f.balanceMinor,
      accountId: account?.id,
      from: "rule",
      ...(atmFee ? { atmFee: true } : {}),
    });
    // Transfers need a target account: always confirm them by hand.
    const missing = !f.amountMinor
      ? "The rule matched but found no amount"
      : !account
        ? f.last4
          ? `No ${bank.name} account ending ${f.last4}`
          : `Several ${bank.name} accounts: pick one`
        : withdrawal && !cash
          ? "Add a Cash account first, then confirm this withdrawal"
          : withdrawal && implausibleBalance(account!.balanceMinor, f.amountMinor!, f.balanceMinor)
            ? "The balance in the message is far from your balance: check it, then confirm"
            : rule.action === "transfer"
            ? "Pick the account the transfer goes to"
            : null;
    if (missing) return { status: "needs_review", ruleId: rule.id, suggestion: { ...suggestion, reason: missing } };
    return {
      status: "parsed",
      ruleId: rule.id,
      suggestion,
      tx: withdrawal
        ? {
            accountId: account!.id,
            direction: "transfer",
            transferAccountId: cash!.id,
            amountMinor: f.amountMinor!,
            currency: (f.currency ?? account!.currency) as TransactionInput["currency"],
            note: f.merchant ? `Cash withdrawal, ${f.merchant}` : "Cash withdrawal",
            atmFee,
          }
        : {
            accountId: account!.id,
            direction: rule.action as "out" | "in" | "transfer",
            amountMinor: f.amountMinor!,
            currency: (f.currency ?? account!.currency) as TransactionInput["currency"],
            merchant: f.merchant ?? null,
            categoryId: suggestion.categoryId ?? null,
          },
      anchorBalanceMinor: withdrawal ? f.balanceMinor : undefined,
    };
  }

  const guess = guessFromSms(body);
  if (guess.isOtp) return { status: "ignored", ruleId: null, drop: true };
  const account = resolveAccount(accounts, bank.id, guess.last4, guess.currency);
  return {
    status: "needs_review",
    ruleId: null,
    suggestion: await withCategory({ ...stripGuess(guess), accountId: account?.id, currency: guess.currency ?? account?.currency, from: "guess", reason: "No rule matched" }),
  };
}

/**
 * A withdrawal re-anchors the account to the balance in the text. A figure far from what we expect
 * (balance minus the amount, by a wide margin) goes to review: a forged or misread message cannot silently reset a balance.
 */
export function implausibleBalance(currentMinor: number, amountMinor: number, statedMinor: number | undefined): boolean {
  if (statedMinor === undefined) return false;
  const expected = currentMinor - amountMinor;
  // Drift is normal (that is why the message re-anchors the balance), an absurd figure is not: allow 5,000 or as much as the expected balance.
  const tolerance = Math.max(500_000, Math.abs(expected));
  return Math.abs(statedMinor - expected) > tolerance;
}

function stripGuess(g: ReturnType<typeof guessFromSms>): SmsSuggestion {
  const rest: SmsSuggestion & { isOtp?: boolean } = { ...g };
  delete rest.isOtp;
  return rest;
}

async function withCategory(s: SmsSuggestion): Promise<SmsSuggestion> {
  const categoryId = await guessCategory(s.merchant, s.direction);
  return categoryId ? { ...s, categoryId } : s;
}

/** Apply an outcome to a stored message: create the transaction, or drop the text, or keep it for review. */
async function apply(row: Pick<SmsRow, "id" | "receivedAt" | "body">, bankId: string | null, outcome: Outcome): Promise<SmsIngestResult> {
  const db = await getDb();
  if (outcome.status === "ignored") {
    await db.update(sms).set({ status: "ignored", body: "", suggestion: null, bankId, ruleId: outcome.ruleId }).where(eq(sms.id, row.id));
    return { id: row.id, status: "ignored", transactionId: null };
  }
  if (outcome.status === "needs_review") {
    await db.update(sms).set({ status: "needs_review", suggestion: outcome.suggestion, bankId, ruleId: outcome.ruleId }).where(eq(sms.id, row.id));
    return { id: row.id, status: "needs_review", transactionId: null };
  }
  // An ATM fee is saved with the withdrawal, before the balance below: the bank's figure stays the balance.
  const tx = await createTransaction({ ...outcome.tx, occurredAt: row.receivedAt.toISOString() }, "sms", { smsMessageId: row.id });
  // The message states the bank's balance after the withdrawal: trust it over our running total.
  if (outcome.anchorBalanceMinor !== undefined) await anchorBalance(outcome.tx.accountId, outcome.anchorBalanceMinor);
  // InstaPay messages do not state the fee: record it so the balance matches the bank.
  await recordInstapayFeeSafely(tx, row.body, outcome.suggestion.direction);
  await matchTransactionSafely(tx);
  await budgetAlertsFor(tx);
  await db.update(sms).set({ status: "parsed", suggestion: outcome.suggestion, bankId, ruleId: outcome.ruleId, transactionId: tx.id }).where(eq(sms.id, row.id));
  return { id: row.id, status: "parsed", transactionId: tx.id };
}

/** POST /ingest/sms: the "Bank SMS" Shortcut sends every message from a bank sender here. */
export async function ingestSms(input: SmsIngestInput): Promise<SmsIngestResult> {
  const data = S.smsIngestInput.parse(input);
  const receivedAt = data.receivedAt ? new Date(data.receivedAt) : new Date();
  const db = await getDb();
  const hash = sha256(dedupeKey(data.sender, data.body, receivedAt));

  const [bank, accounts] = await Promise.all([bankForSender(data.sender), listAccounts()]);

  // Duplicate: the same text from the same sender (or another sender name of the same bank) within the window.
  const sameSource = bank ? sql`(${sms.sender} = ${normalizeSender(data.sender)} or ${sms.bankId} = ${bank.id})` : sql`${sms.sender} = ${normalizeSender(data.sender)}`;
  const [dup] = await db
    .select({ id: sms.id, transactionId: sms.transactionId })
    .from(sms)
    .where(
      sql`${sms.dedupeHash} = ${hash} or (${sameSource} and ${sms.body} = ${normalizeBody(data.body)}
        and ${sms.receivedAt} between ${new Date(receivedAt.getTime() - DUPLICATE_WINDOW_MS)} and ${new Date(receivedAt.getTime() + DUPLICATE_WINDOW_MS)})`,
    )
    .limit(1);
  if (dup) return { id: dup.id, status: "duplicate", transactionId: dup.transactionId };

  const outcome = await classify(data.body, bank, accounts);
  const inserted = await db
    .insert(sms)
    .values({
      sender: normalizeSender(data.sender),
      // Ignore rules (OTPs) drop the text: only the duplicate-check hash is kept.
      body: outcome.status === "ignored" ? "" : normalizeBody(data.body),
      receivedAt,
      dedupeHash: hash,
      status: "needs_review",
      bankId: bank?.id ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: sms.id, receivedAt: sms.receivedAt, body: sms.body });
  const row = inserted[0];
  if (!row) {
    const [existing] = await db.select({ id: sms.id, transactionId: sms.transactionId }).from(sms).where(eq(sms.dedupeHash, hash));
    return { id: existing!.id, status: "duplicate", transactionId: existing!.transactionId };
  }
  const result = await apply(row, bank?.id ?? null, outcome);
  if (result.status === "needs_review" && outcome.status === "needs_review") {
    await sendPush("review", [
      { title: `${bank?.name ?? normalizeSender(data.sender)} message to review`, body: outcome.suggestion.reason ?? "It could not be read on its own. Confirm or fix it.", url: `/review/${row.id}` },
    ]);
  }
  return result;
}

// ---------- Review inbox ----------
async function toApi(rows: SmsRow[]): Promise<SmsMessage[]> {
  const [banks, accounts] = await Promise.all([listBanks(), listAccounts({ includeArchived: true })]);
  const bankName = new Map(banks.map((b) => [b.id, b.name]));
  return rows.map((r) => {
    const s = r.suggestion;
    let balanceMatches: boolean | undefined;
    const account = s?.accountId ? accounts.find((a) => a.id === s.accountId) : undefined;
    if (s?.balanceMinor && s.amountMinor && account) {
      const after = account.balanceMinor + (s.direction === "in" ? s.amountMinor : -s.amountMinor);
      balanceMatches = Math.abs(after - s.balanceMinor) < 100; // within 1 EGP
    }
    return {
      id: r.id,
      sender: r.sender,
      body: r.body,
      receivedAt: r.receivedAt.toISOString(),
      status: r.status,
      bankId: r.bankId,
      ruleId: r.ruleId,
      transactionId: r.transactionId,
      suggestion: s ? { ...(s as SmsMessage["suggestion"] & object), currency: s.currency, balanceMatches } : null,
      bankName: r.bankId ? (bankName.get(r.bankId) ?? null) : null,
      instapay: isInstapaySent(r.body, s?.direction),
    };
  });
}

export async function listReviewInbox(): Promise<List<SmsMessage>> {
  const db = await getDb();
  const rows = await db.select().from(sms).where(eq(sms.status, "needs_review")).orderBy(desc(sms.receivedAt)).limit(200);
  return { items: await toApi(rows), nextCursor: null };
}

export async function reviewCount(): Promise<number> {
  const db = await getDb();
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(sms).where(eq(sms.status, "needs_review"));
  return r?.n ?? 0;
}

/** Confirm (save the transaction, edited or as suggested) or ignore a waiting message. */
export async function resolveReview(id: string, action: ReviewAction): Promise<SmsMessage> {
  const data = S.reviewAction.parse(action);
  const db = await getDb();
  const [row] = await db.select().from(sms).where(eq(sms.id, id));
  if (!row) throw notFound("Message");
  if (row.status !== "needs_review") throw badRequest("This message was already handled");

  if (data.action === "ignore") {
    const [updated] = await db.update(sms).set({ status: "ignored" }).where(eq(sms.id, id)).returning();
    return (await toApi([updated!]))[0]!;
  }

  const s = row.suggestion ?? {};
  const input: TransactionInput = data.transaction ?? {
    accountId: s.accountId ?? "",
    direction: s.direction ?? "out",
    amountMinor: s.amountMinor ?? 0,
    currency: s.currency as TransactionInput["currency"],
    merchant: s.merchant ?? null,
    categoryId: s.categoryId ?? null,
  };
  // A withdrawal read from the message: its ATM fee goes with it unless the form says otherwise
  if (input.atmFee === undefined && s.atmFee) input.atmFee = true;
  if (!input.accountId) throw badRequest("Pick the account first");
  if (!input.amountMinor) throw badRequest("Enter the amount first");
  const tx = await createTransaction({ ...input, occurredAt: input.occurredAt ?? row.receivedAt.toISOString() }, "sms", { smsMessageId: id, by: "review" });
  await recordInstapayFeeSafely(tx, row.body, s.direction);
  await matchTransactionSafely(tx);
  await budgetAlertsFor(tx);
  const [updated] = await db.update(sms).set({ status: "confirmed", transactionId: tx.id }).where(eq(sms.id, id)).returning();
  return (await toApi([updated!]))[0]!;
}

/** Run the rules again over every waiting message (after you add or change a rule). */
export async function reparseWaiting(): Promise<{ checked: number; parsed: number; ignored: number; waiting: number }> {
  const db = await getDb();
  const rows = await db.select().from(sms).where(eq(sms.status, "needs_review")).orderBy(asc(sms.receivedAt));
  const [banks, accounts] = await Promise.all([listBanks(), listAccounts()]);
  const counts = { checked: rows.length, parsed: 0, ignored: 0, waiting: 0 };
  for (const row of rows) {
    const bank = banks.find((b) => b.smsSenders.includes(row.sender)) ?? null;
    const outcome = await classify(row.body, bank, accounts);
    const res = await apply(row, bank?.id ?? null, outcome);
    if (res.status === "parsed") counts.parsed++;
    else if (res.status === "ignored") counts.ignored++;
    else counts.waiting++;
  }
  return counts;
}

/** Number of waiting messages a rule's bank has (for "Save and re-run on N waiting messages"). */
export async function waitingForBanks(bankIds: string[]): Promise<number> {
  if (!bankIds.length) return 0;
  const db = await getDb();
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(sms).where(and(eq(sms.status, "needs_review"), inArray(sms.bankId, bankIds)));
  return r?.n ?? 0;
}

/** For the rule tester: what a matching message would become. */
export function describeOutcome(s: SmsSuggestion, categoryName?: string): string {
  const amount = s.amountMinor ? formatMoney(s.amountMinor, s.currency ?? "EGP", { direction: s.direction }) : "no amount";
  return [amount, categoryName].filter(Boolean).join(", ");
}
