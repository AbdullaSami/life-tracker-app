import { beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { CIB_RULES } from "@life/sms-parser";
import { getDb, schema } from "@/db";
import { freshDb } from "@/test/db";
import { createBank } from "@/lib/banks";
import { ATM_FEE_MERCHANT, instapayCashNote } from "@life/domain";
import { backfillInstapayFees, createAccount, deleteTransaction, getAccount, getTransaction, INSTAPAY_FEE_MERCHANT, listTransactions, moneySummary, updateTransaction } from "@/lib/money";
import { ingestSms, listReviewInbox, resolveReview } from "./pipeline";
import { createRule } from "./rules";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));

const sent = (amount: string, ref: string) =>
  `يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ ${amount} جم من حسابك المنتهي بـ ********6492 برقم مرجعي ${ref} بتاريخ 13-12-2026 11:33 للمزيد، برجاء الاتصال بـ 19666`;
const received = CIB_RULES.find((r) => r.name === "InstaPay received")!.sample;

let account: string;
let bank: string;

async function feesFor(smsId: string) {
  const db = await getDb();
  const t = schema.transactions;
  return db.select().from(t).where(and(eq(t.smsMessageId, smsId), eq(t.merchant, INSTAPAY_FEE_MERCHANT)));
}

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  bank = (await createBank({ name: "CIB", smsSenders: ["CIB"] })).id;
  account = (await createAccount({ bankId: bank, name: "Current account", kind: "bank", last4: "6492", openingBalanceMinor: 1_000_000 })).id;
  for (const r of CIB_RULES) await createRule({ bankId: bank, name: r.name, pattern: r.pattern, action: r.action, priority: r.priority, sample: r.sample });
});

describe("InstaPay fees", () => {
  it("adds the 0.50 EGP minimum to a 75 EGP transfer, on the same account, as a Bank fees expense", async () => {
    const r = await ingestSms({ sender: "CIB", body: sent("75.00", "a1") });
    expect(r.status).toBe("parsed");
    const [fee] = await feesFor(r.id);
    expect(fee).toMatchObject({ accountId: account, direction: "out", amountMinor: 50, currency: "EGP", source: "sms" });
    expect(fee!.note).toBe("InstaPay minimum fee (0.1% of 75 EGP is under 0.50 EGP)");
    // 10,000 opening - 75 - 0.50
    expect((await getAccount(account)).balanceMinor).toBe(1_000_000 - 7_500 - 50);
  });

  it("charges 0.1% in between and caps the fee at 20.00 EGP", async () => {
    const mid = await ingestSms({ sender: "CIB", body: sent("1,234.56", "b2") });
    expect((await feesFor(mid.id))[0]!.amountMinor).toBe(123);
    const big = await ingestSms({ sender: "CIB", body: sent("50,000.00", "c3") });
    expect((await feesFor(big.id))[0]!.amountMinor).toBe(2_000);
  });

  it("charges nothing on money received", async () => {
    const r = await ingestSms({ sender: "CIB", body: received });
    expect(r.status).toBe("parsed");
    expect(await feesFor(r.id)).toHaveLength(0);
  });

  it("counts the fee in Spent under Bank fees", async () => {
    const m = await moneySummary("2026-12-01");
    const fees = m.byCategory.find((c) => c.name === "Bank fees")!;
    expect(fees.spentMinor).toBe(50 + 123 + 2_000);
  });

  it("adds the fee when an InstaPay message is confirmed from the review inbox", async () => {
    // A transfer from an account the rules cannot match waits for review
    const body = sent("2,000.00", "d4").replace("6492", "9999");
    const r = await ingestSms({ sender: "CIB", body });
    expect(r.status).toBe("needs_review");
    await resolveReview(r.id, { action: "confirm", transaction: { accountId: account, direction: "out", amountMinor: 200_000, currency: "EGP" } });
    expect((await feesFor(r.id))[0]!.amountMinor).toBe(200);
  });

  it("the daily job adds missing fees once, and never twice", async () => {
    const db = await getDb();
    // A transfer saved before fees were recorded: remove its fee
    const old = await ingestSms({ sender: "CIB", body: sent("500.00", "e5") });
    await db.delete(schema.transactions).where(and(eq(schema.transactions.smsMessageId, old.id), eq(schema.transactions.merchant, INSTAPAY_FEE_MERCHANT)));
    expect(await feesFor(old.id)).toHaveLength(0);

    expect(await backfillInstapayFees()).toEqual({ checked: 5, added: 1 });
    expect((await feesFor(old.id))[0]!.amountMinor).toBe(50); // 500 EGP: exactly the 0.50 minimum
    expect(await backfillInstapayFees()).toEqual({ checked: 5, added: 0 });
    const all = await listTransactions({ q: INSTAPAY_FEE_MERCHANT, limit: 50 });
    expect(all.items).toHaveLength(5);
  });
});

describe("InstaPay: got cash for it", () => {
  let cash: string;
  const receivedFrom = (amount: string, ref: string) => received.replace("600.00", amount).replace("45657427", ref);

  async function feeRows(smsId: string) {
    const db = await getDb();
    const t = schema.transactions;
    return db.select().from(t).where(eq(t.smsMessageId, smsId));
  }

  beforeAll(async () => {
    cash = (await createAccount({ name: "Cash", kind: "cash", openingBalanceMinor: 100_000 })).id;
  });

  it("turns money you sent into a transfer to Cash: the InstaPay fee stays on the bank account, never an ATM fee", async () => {
    const r = await ingestSms({ sender: "CIB", body: sent("165.00", "g1") });
    const tx = await getTransaction(r.transactionId!);
    expect(tx.instapay).toBe(true);
    const cashBefore = (await getAccount(cash)).balanceMinor;
    // Even if an ATM fee is asked for, a cash handover by InstaPay has none
    const moved = await updateTransaction(tx.id, { direction: "transfer", transferAccountId: cash, categoryId: null, merchant: null, note: instapayCashNote("Ali"), atmFee: true });
    expect(moved).toMatchObject({ accountId: account, transferAccountId: cash, note: "Cash via InstaPay, Ali", atmFee: null, instapay: true });
    const rows = await feeRows(r.id);
    expect(rows.filter((x) => x.merchant === ATM_FEE_MERCHANT)).toHaveLength(0);
    const fees = rows.filter((x) => x.merchant === INSTAPAY_FEE_MERCHANT);
    expect(fees).toHaveLength(1);
    expect(fees[0]).toMatchObject({ accountId: account, amountMinor: 50 });
    expect((await getAccount(cash)).balanceMinor).toBe(cashBefore + 16_500);
    // The daily job keeps it as it is
    await backfillInstapayFees();
    expect((await feeRows(r.id)).filter((x) => x.merchant === INSTAPAY_FEE_MERCHANT)).toHaveLength(1);
  });

  it("never puts a fee on Cash for money you received and turned into a transfer from Cash", async () => {
    const r = await ingestSms({ sender: "CIB", body: receivedFrom("165.00", "h2") });
    expect(r.status).toBe("parsed");
    expect((await getTransaction(r.transactionId!)).instapay).toBeUndefined();
    await updateTransaction(r.transactionId!, { direction: "transfer", accountId: cash, transferAccountId: account, categoryId: null, merchant: null });
    await backfillInstapayFees();
    expect((await feeRows(r.id)).filter((x) => x.merchant === INSTAPAY_FEE_MERCHANT)).toHaveLength(0);
  });

  it("never puts a fee on Cash when a transfer you sent is recorded from Cash", async () => {
    const r = await ingestSms({ sender: "CIB", body: sent("200.00", "i3") });
    const db = await getDb();
    await db.delete(schema.transactions).where(and(eq(schema.transactions.smsMessageId, r.id), eq(schema.transactions.merchant, INSTAPAY_FEE_MERCHANT)));
    await updateTransaction(r.transactionId!, { direction: "transfer", accountId: cash, transferAccountId: account, categoryId: null, merchant: null });
    await backfillInstapayFees();
    expect((await feeRows(r.id)).filter((x) => x.merchant === INSTAPAY_FEE_MERCHANT)).toHaveLength(0);
  });

  it("does not bring back a fee you deleted", async () => {
    const r = await ingestSms({ sender: "CIB", body: sent("300.00", "j4") });
    const [fee] = (await feeRows(r.id)).filter((x) => x.merchant === INSTAPAY_FEE_MERCHANT);
    await deleteTransaction(fee!.id, "dashboard");
    await backfillInstapayFees();
    expect((await feeRows(r.id)).filter((x) => x.merchant === INSTAPAY_FEE_MERCHANT)).toHaveLength(0);
  });

  it("marks an InstaPay message you sent in the review inbox, and confirming it as cash keeps the fee on the bank", async () => {
    const body = sent("400.00", "k5").replace("6492", "8888");
    const r = await ingestSms({ sender: "CIB", body });
    expect(r.status).toBe("needs_review");
    const inbox = await listReviewInbox();
    expect(inbox.items.find((m) => m.id === r.id)!.instapay).toBe(true);
    await resolveReview(r.id, { action: "confirm", transaction: { accountId: account, direction: "transfer", transferAccountId: cash, amountMinor: 40_000, currency: "EGP", note: instapayCashNote(), atmFee: false } });
    const rows = await feeRows(r.id);
    expect(rows.find((x) => x.merchant === INSTAPAY_FEE_MERCHANT)).toMatchObject({ accountId: account, amountMinor: 50 });
    expect(rows.filter((x) => x.merchant === ATM_FEE_MERCHANT)).toHaveLength(0);
  });
});
