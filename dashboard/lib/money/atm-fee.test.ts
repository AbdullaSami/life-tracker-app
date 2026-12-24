import { beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { ATM_FEE_MERCHANT } from "@life/domain";
import { CIB_RULES } from "@life/sms-parser";
import { getDb, schema } from "@/db";
import { freshDb } from "@/test/db";
import { createBank } from "@/lib/banks";
import { ingestSms, resolveReview } from "@/lib/sms/pipeline";
import { createRule } from "@/lib/sms/rules";
import {
  createAccount,
  createTransaction,
  deleteTransaction,
  findDuplicates,
  getAccount,
  getTransaction,
  listPossibleDuplicates,
  listTransactionHistory,
  moneySummary,
  undoTransactionChange,
  updateTransaction,
} from "@/lib/money";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-20T10:00:00Z"));

let bankAcc: string;
let otherAcc: string;
let cash: string;

const withdrawal = (atm: string, amount = "1000.00", balance = "1880.70", card = "3416") =>
  `تم سحب مبلغ  EGP ${amount}  من بطاقة الخصم المباشر المنتهية بـ **${card} من ${atm} في 20/12/26 09:45 ، الرصيد المتاح EGP ${balance}`;

async function feeOf(id: string) {
  const db = await getDb();
  const t = schema.transactions;
  return db.select().from(t).where(and(eq(t.feeForTransactionId, id), eq(t.merchant, ATM_FEE_MERCHANT)));
}

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  const bank = (await createBank({ name: "CIB", smsSenders: ["CIB"] })).id;
  bankAcc = (await createAccount({ bankId: bank, name: "Current account", kind: "bank", last4: "6492", cardLast4: "3416", openingBalanceMinor: 500_000 })).id;
  otherAcc = (await createAccount({ bankId: bank, name: "Second account", kind: "bank", last4: "7777", openingBalanceMinor: 100_000 })).id;
  cash = (await createAccount({ name: "Cash", kind: "cash" })).id;
  for (const r of CIB_RULES) await createRule({ bankId: bank, name: r.name, pattern: r.pattern, action: r.action, priority: r.priority, sample: r.sample });
});

describe("another bank's ATM fee", () => {
  it("a bank message from another bank's ATM adds 5 EGP under Bank fees, and the balance stays the bank's figure", async () => {
    const r = await ingestSms({ sender: "CIB", body: withdrawal("BM GAS STATION SADAT 2") });
    expect(r.status).toBe("parsed");
    const tx = await getTransaction(r.transactionId!);
    const [fee] = await feeOf(tx.id);
    expect(fee).toMatchObject({ accountId: bankAcc, direction: "out", amountMinor: 500, currency: "EGP", source: "sms", note: "Another bank's ATM fee (BM GAS STATION SADAT 2)" });
    expect(fee!.occurredAt.getTime()).toBe(new Date(tx.occurredAt).getTime());
    expect(tx.atmFee).toMatchObject({ id: fee!.id, amountMinor: 500 });
    // "الرصيد المتاح EGP 1880.70": the message's balance is the account's balance
    expect((await getAccount(bankAcc)).balanceMinor).toBe(188_070);
    expect((await getAccount(cash)).balanceMinor).toBe(100_000);
    const m = await moneySummary("2026-12-01");
    expect(m.byCategory.find((c) => c.name === "Bank fees")!.spentMinor).toBe(500);
  });

  it("the bank's own ATM costs nothing", async () => {
    const r = await ingestSms({ sender: "CIB", body: withdrawal("CIB Aghakhan Br", "500.00", "1380.70") });
    expect(r.status).toBe("parsed");
    expect(await feeOf(r.transactionId!)).toHaveLength(0);
    expect((await getTransaction(r.transactionId!)).atmFee).toBeNull();
  });

  it("by hand: off unless you switch it on", async () => {
    const plain = await createTransaction({ accountId: bankAcc, direction: "transfer", transferAccountId: cash, amountMinor: 20_000 });
    expect(await feeOf(plain.id)).toHaveLength(0);
    const withFee = await createTransaction({ accountId: bankAcc, direction: "transfer", transferAccountId: cash, amountMinor: 30_000, atmFee: true });
    expect((await feeOf(withFee.id))[0]).toMatchObject({ accountId: bankAcc, amountMinor: 500, source: "manual" });
  });

  it("only a cash withdrawal in EGP can carry it", async () => {
    const toBank = await createTransaction({ accountId: bankAcc, direction: "transfer", transferAccountId: otherAcc, amountMinor: 10_000, atmFee: true });
    const deposit = await createTransaction({ accountId: cash, direction: "transfer", transferAccountId: bankAcc, amountMinor: 10_000, atmFee: true });
    expect(await feeOf(toBank.id)).toHaveLength(0);
    expect(await feeOf(deposit.id)).toHaveLength(0);
  });

  it("edits keep the fee in step: account and date follow, the switch adds or removes it, another type drops it", async () => {
    const w = await createTransaction({ accountId: bankAcc, direction: "transfer", transferAccountId: cash, amountMinor: 40_000, atmFee: true, occurredAt: "2026-12-19T08:00:00Z" });
    await updateTransaction(w.id, { accountId: otherAcc, occurredAt: "2026-12-18T08:00:00Z" });
    const [fee] = await feeOf(w.id);
    expect(fee).toMatchObject({ accountId: otherAcc });
    expect(fee!.occurredAt.toISOString()).toBe("2026-12-18T08:00:00.000Z");

    await updateTransaction(w.id, { atmFee: false });
    expect(await feeOf(w.id)).toHaveLength(0);
    await updateTransaction(w.id, { atmFee: true });
    expect(await feeOf(w.id)).toHaveLength(1);
    // An edit that doesn't mention the switch keeps it
    await updateTransaction(w.id, { note: "Cash for the plumber" });
    expect(await feeOf(w.id)).toHaveLength(1);

    await updateTransaction(w.id, { direction: "out", transferAccountId: null });
    expect(await feeOf(w.id)).toHaveLength(0);
  });

  it("deleting the withdrawal deletes its fee, and Restore brings both back", async () => {
    const w = await createTransaction({ accountId: bankAcc, direction: "transfer", transferAccountId: cash, amountMinor: 50_000, atmFee: true });
    const [fee] = await feeOf(w.id);
    const before = (await getAccount(bankAcc)).balanceMinor;
    await deleteTransaction(w.id, "dashboard");
    expect(await feeOf(w.id)).toHaveLength(0);
    expect((await getAccount(bankAcc)).balanceMinor).toBe(before + 50_000 + 500);

    const [del] = await listTransactionHistory(w.id);
    expect(del!.action).toBe("delete");
    await undoTransactionChange(del!.id, "dashboard");
    const back = await feeOf(w.id);
    expect(back).toHaveLength(1);
    expect(back[0]!.id).toBe(fee!.id);
    expect((await getAccount(bankAcc)).balanceMinor).toBe(before);
  });

  it("fees never look like duplicates of each other or of their withdrawal", async () => {
    const a = await createTransaction({ accountId: bankAcc, direction: "transfer", transferAccountId: cash, amountMinor: 60_000, atmFee: true });
    const b = await createTransaction({ accountId: bankAcc, direction: "transfer", transferAccountId: cash, amountMinor: 70_000, atmFee: true });
    const fees = [...(await feeOf(a.id)), ...(await feeOf(b.id))].map((f) => f.id);
    const pairs = await listPossibleDuplicates();
    expect(pairs.some((p) => fees.includes(p.a.id) || fees.includes(p.b.id))).toBe(false);
    // A 5 EGP expense you type by hand on the same account is still checked against them
    const hits = await findDuplicates({ accountId: bankAcc, direction: "out", amountMinor: 500 });
    expect(hits.length).toBeGreaterThan(0);
  });

  it("from the review inbox: the fee read from the message is saved, unless you switch it off", async () => {
    const r1 = await ingestSms({ sender: "CIB", body: withdrawal("NBE TAGAMOA", "200.00", "1000.00", "9999") });
    expect(r1.status).toBe("needs_review");
    await resolveReview(r1.id, { action: "confirm", transaction: { accountId: bankAcc, direction: "transfer", transferAccountId: cash, amountMinor: 20_000 } });
    const db = await getDb();
    const [m1] = await db.select().from(schema.smsMessages).where(eq(schema.smsMessages.id, r1.id));
    expect(await feeOf(m1!.transactionId!)).toHaveLength(1);

    const r2 = await ingestSms({ sender: "CIB", body: withdrawal("NBE TAGAMOA", "300.00", "700.00", "9999") });
    await resolveReview(r2.id, { action: "confirm", transaction: { accountId: bankAcc, direction: "transfer", transferAccountId: cash, amountMinor: 30_000, atmFee: false } });
    const [m2] = await db.select().from(schema.smsMessages).where(eq(schema.smsMessages.id, r2.id));
    expect(await feeOf(m2!.transactionId!)).toHaveLength(0);
  });
});
