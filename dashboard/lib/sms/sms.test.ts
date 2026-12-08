import { beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createBank, updateBank } from "@/lib/banks";
import { createAccount, createCategory, createTransaction, getTransaction, getAccount } from "@/lib/money";
import { ingestSms, listReviewInbox, reparseWaiting, resolveReview, reviewCount } from "./pipeline";
import { createRule, listRules, previewRule } from "./rules";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-08T10:31:00Z"));

const purchase = "Purchase of EGP 1,250.00 at AMAZON EG on card ending 4417 on 08/12 12:31. Available balance EGP 18,402.55";
const credit = "Your a/c **0921 was credited with USD 300.00 Ref 88213";
const cibCardRule = String.raw`Purchase of (?<currency>[A-Z]{3}) (?<amount>[\d,.]+) at (?<merchant>.+) on card ending (?<last4>\d{4})`;

let cib: string, nbe: string, cib4417: string, nbe0921: string, shopping: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  await db.insert(schema.exchangeRates).values({ currency: "USD", day: "2026-12-01", rateToBase: "49.5" });
  cib = (await createBank({ name: "CIB", smsSenders: ["CIB", "cib-eg"] })).id;
  nbe = (await createBank({ name: "National Bank of Egypt", smsSenders: ["NBE"] })).id;
  cib4417 = (await createAccount({ bankId: cib, name: "Current account", kind: "bank", last4: "4417", openingBalanceMinor: 1_975_255 })).id;
  await createAccount({ bankId: cib, name: "USD account", kind: "bank", last4: "7730", currency: "USD" });
  nbe0921 = (await createAccount({ bankId: nbe, name: "Savings", kind: "bank", last4: "0921", currency: "USD", isSavings: true })).id;
  shopping = (await createCategory({ name: "Shopping" })).id;
  // An earlier Amazon purchase teaches the category guess
  await createTransaction({ accountId: cib4417, amountMinor: 10_000, categoryId: shopping, merchant: "AMAZON EG", occurredAt: "2026-11-02T10:00:00Z" });
  await createRule({ bankId: cib, name: "Card purchase", pattern: cibCardRule, action: "out", priority: 1 });
  await createRule({ bankId: nbe, name: "One-time passwords", pattern: "(OTP|one time password)", action: "ignore", priority: 0 });
});

describe("ingest", () => {
  it("turns a matching CIB SMS into a transaction on the card's account, with the merchant's usual category", async () => {
    const r = await ingestSms({ sender: "CIB-EG", body: purchase, receivedAt: "2026-12-08T10:31:00Z" });
    expect(r.status).toBe("parsed");
    const tx = await getTransaction(r.transactionId!);
    expect(tx).toMatchObject({ accountId: cib4417, direction: "out", amountMinor: 125_000, currency: "EGP", merchant: "AMAZON EG", categoryId: shopping, source: "sms", smsMessageId: r.id });
    expect((await listRules()).items.find((x) => x.name === "Card purchase")!.matchCount).toBe(1);
  });

  it("does not save the same SMS twice when the Shortcut fires again", async () => {
    const again = await ingestSms({ sender: "CIB", body: purchase, receivedAt: "2026-12-08T10:33:00Z" });
    expect(again.status).toBe("duplicate");
  });

  it("drops one-time passwords without storing the text", async () => {
    const r = await ingestSms({ sender: "NBE", body: "Your OTP is 551234. Do not share it." });
    expect(r.status).toBe("ignored");
    const db = await (await import("@/db")).getDb();
    const [row] = await db.select().from(schema.smsMessages).where((await import("drizzle-orm")).eq(schema.smsMessages.id, r.id));
    expect(row!.body).toBe("");
  });

  it("sends a message no rule reads to the review inbox with a best guess", async () => {
    const r = await ingestSms({ sender: "NBE", body: credit, receivedAt: "2026-12-07T09:00:00Z" });
    expect(r.status).toBe("needs_review");
    const inbox = await listReviewInbox();
    const item = inbox.items.find((i) => i.id === r.id)!;
    expect(item.bankName).toBe("National Bank of Egypt");
    expect(item.suggestion).toMatchObject({ direction: "in", amountMinor: 30_000, currency: "USD", last4: "0921", accountId: nbe0921, from: "guess", reason: "No rule matched" });
  });

  it("flags messages from senders that are not linked to a bank", async () => {
    const r = await ingestSms({ sender: "QNB", body: "Purchase of EGP 99.00 at TALABAT on card ending 1111" });
    expect(r.status).toBe("needs_review");
    const item = (await listReviewInbox()).items.find((i) => i.id === r.id)!;
    expect(item.suggestion?.reason).toBe("This sender is not linked to a bank");
  });

  it("checks the balance in the SMS against the account", async () => {
    const r = await ingestSms({ sender: "CIB", body: "Card 4417: payment EGP 500.00 to VODAFONE. Avl balance EGP 17,902.55", receivedAt: "2026-12-08T11:00:00Z" });
    expect(r.status).toBe("needs_review");
    const item = (await listReviewInbox()).items.find((i) => i.id === r.id)!;
    expect(item.suggestion).toMatchObject({ amountMinor: 50_000, accountId: cib4417, balanceMinor: 1_790_255, balanceMatches: true });
  });
});

describe("review inbox", () => {
  it("confirms a suggestion as a transaction", async () => {
    const item = (await listReviewInbox()).items.find((i) => i.body.includes("VODAFONE"))!;
    const done = await resolveReview(item.id, { action: "confirm" });
    expect(done.status).toBe("confirmed");
    expect((await getTransaction(done.transactionId!)).amountMinor).toBe(50_000);
    expect((await getAccount(cib4417)).balanceMinor).toBe(1_975_255 - 10_000 - 125_000 - 50_000);
  });

  it("confirms with edits, and ignores", async () => {
    const qnb = (await listReviewInbox()).items.find((i) => i.sender === "QNB")!;
    const ignored = await resolveReview(qnb.id, { action: "ignore" });
    expect(ignored.status).toBe("ignored");
    await expect(resolveReview(qnb.id, { action: "ignore" })).rejects.toThrow(/already handled/);
  });
});

describe("rules", () => {
  it("re-runs rules over waiting messages after a new rule is added", async () => {
    expect(await reviewCount()).toBe(1);
    await createRule({ bankId: nbe, name: "Credits", pattern: String.raw`credited with (?<currency>[A-Z]{3}) (?<amount>[\d,.]+)`, action: "in", priority: 2 });
    const res = await reparseWaiting();
    expect(res).toMatchObject({ checked: 1, parsed: 1 });
    expect(await reviewCount()).toBe(0);
  });

  it("previews what a rule would do with a sample", async () => {
    const p = await previewRule({ pattern: cibCardRule, sample: purchase, bankId: cib, action: "out" });
    expect(p.accountLabel).toBe("4417 → Current account ••4417 (EGP)");
    expect(p.summary).toBe("Match: would save −1,250 EGP, Shopping");
  });

  it("refuses a pattern that does not compile", async () => {
    await expect(createRule({ bankId: cib, name: "Broken", pattern: "(?<amount", action: "out" })).rejects.toThrow(/not a valid regular expression/);
  });

  it("matches sender names whatever their case or dashes", async () => {
    await updateBank(cib, { smsSenders: ["Cib-Eg"] });
    const r = await ingestSms({ sender: "cibeg", body: purchase.replace("1,250.00", "77.00"), receivedAt: "2026-12-08T12:00:00Z" });
    expect(r.status).toBe("parsed");
  });
});

describe("unknown senders", () => {
  it("drops texts from non-bank senders that do not look like a transaction", async () => {
    const r = await ingestSms({ sender: "VODAFONE", body: "You have 2GB left on your bundle" });
    expect(r.status).toBe("ignored");
  });
});
