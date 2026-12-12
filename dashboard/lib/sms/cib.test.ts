import { beforeAll, describe, expect, it, vi } from "vitest";
import { CA_EGYPT_RULES, CIB_RULES } from "@life/sms-parser";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createBank } from "@/lib/banks";
import { createAccount, getAccount, getTransaction } from "@/lib/money";
import { ingestSms } from "./pipeline";
import { createRule } from "./rules";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));

let account: string;
let salaryAccount: string;
let cash: string;
const sample = (name: string) => CIB_RULES.find((r) => r.name === name)!.sample;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  const bank = (await createBank({ name: "CIB", smsSenders: ["CIB"] })).id;
  // One account: transfers carry its number (6492), card messages the card (3416)
  account = (await createAccount({ bankId: bank, name: "Current account", kind: "bank", last4: "6492", cardLast4: "3416", openingBalanceMinor: 500_000 })).id;
  cash = (await createAccount({ name: "Cash", kind: "cash" })).id;
  const ca = (await createBank({ name: "CA Egypt", smsSenders: ["CA-Egypt"] })).id;
  salaryAccount = (await createAccount({ bankId: ca, name: "Salary account", kind: "bank", last4: "5171" })).id;
  for (const r of CA_EGYPT_RULES) await createRule({ bankId: ca, name: r.name, pattern: r.pattern, action: r.action, priority: r.priority, sample: r.sample });
  for (const r of CIB_RULES) await createRule({ bankId: bank, name: r.name, pattern: r.pattern, action: r.action, priority: r.priority, sample: r.sample });
});

async function ingest(body: string, sender = "CIB") {
  const r = await ingestSms({ sender, body });
  return { ...r, tx: r.transactionId ? await getTransaction(r.transactionId) : null };
}

describe("CIB messages end to end", () => {
  it("ATM withdrawal: moves the cash to the Cash account and sets the bank balance from the message", async () => {
    const r = await ingest(sample("ATM withdrawal"));
    expect(r.status).toBe("parsed");
    // Card digits find the bank account; the money goes to Cash, so it is a transfer, not spending
    expect(r.tx).toMatchObject({ accountId: account, direction: "transfer", transferAccountId: cash, amountMinor: 100_000 });
    expect(r.tx?.note).toContain("BM GAS STATION SADAT 2");
    expect((await getAccount(cash)).balanceMinor).toBe(100_000);
    expect((await getAccount(account)).balanceMinor).toBe(188_070); // "الرصيد المتاح EGP 1880.70" in the message
  });
  it("Apple Pay purchase", async () => {
    const r = await ingest(sample("Card or Apple Pay purchase"));
    expect(r.tx).toMatchObject({ accountId: account, direction: "out", amountMinor: 4_890, merchant: "KAZYON" });
  });
  it("InstaPay out: account digits find the same account", async () => {
    const r = await ingest(sample("InstaPay sent"));
    expect(r.tx).toMatchObject({ accountId: account, direction: "out", amountMinor: 7_500 });
  });
  it("InstaPay in keeps the sender's name", async () => {
    const r = await ingest(sample("InstaPay received"));
    expect(r.tx).toMatchObject({ accountId: account, direction: "in", amountMinor: 60_000, merchant: "SAMY ABDEL FATTAH ABDEL" });
  });
  it("a declined transaction is dropped, not saved", async () => {
    const r = await ingest(sample("Declined card transaction"));
    expect(r.status).toBe("ignored");
    expect(r.tx).toBeNull();
  });
  it("CA Egypt salary lands as income on the salary account", async () => {
    const r = await ingest(CA_EGYPT_RULES[0]!.sample, "CA-Egypt");
    expect(r.status).toBe("parsed");
    expect(r.tx).toMatchObject({ accountId: salaryAccount, direction: "in", amountMinor: 1_800_000, merchant: "تحويل مرتبات" });
  });
});
