import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createBank } from "@/lib/banks";
import { createAccount, createCategory, getTransaction, moneySummary } from "@/lib/money";
import { ingestSms } from "@/lib/sms/pipeline";
import { createRule } from "@/lib/sms/rules";
import {
  createSubscription,
  getSubscription,
  listPayments,
  markPaid,
  sendSubscriptionAlerts,
  subscriptionCalendar,
  subscriptionsOverview,
  undoPayment,
  updateSubscription,
} from "./subscriptions";

// Tuesday 8 December 2026, 12:00 in Cairo
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-08T10:00:00Z"));

const purchase = (merchant: string, amount: string, at: string) => ({
  sender: "CIB",
  body: `Purchase of EGP ${amount} at ${merchant} on card ending 4417 on ${at}. Available balance EGP 9,000.00`,
});

let cib4417: string, cash: string, subsCategory: string;
let internet: string, electricity: string, netflix: string, spotify: string, domain: string, icloud: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  const cib = (await createBank({ name: "CIB", smsSenders: ["CIB"] })).id;
  cib4417 = (await createAccount({ bankId: cib, name: "Current account", kind: "bank", last4: "4417", openingBalanceMinor: 1_000_000 })).id;
  cash = (await createAccount({ name: "Cash", kind: "cash" })).id;
  subsCategory = (await createCategory({ name: "Subscriptions", isFixed: true })).id;
  await createRule({ bankId: cib, name: "Card purchase", action: "out", priority: 1, pattern: String.raw`Purchase of (?<currency>[A-Z]{3}) (?<amount>[\d,.]+) at (?<merchant>.+) on card ending (?<last4>\d{4})` });

  internet = (await createSubscription({ name: "Internet, WE", kind: "bill", amountMinor: 69_000, nextDueOn: "2026-12-11", accountId: cib4417, merchantMatch: "WE" })).id;
  electricity = (await createSubscription({ name: "Electricity", kind: "bill", amountMinor: 54_000, nextDueOn: "2026-12-15", accountId: cash, amountVaries: true })).id;
  netflix = (await createSubscription({ name: "Netflix", kind: "subscription", amountMinor: 24_000, nextDueOn: "2026-12-01", accountId: cib4417, merchantMatch: "Netflix", categoryId: subsCategory })).id;
  icloud = (await createSubscription({ name: "iCloud+ 50 GB", kind: "subscription", amountMinor: 5_000, nextDueOn: "2026-12-21" })).id;
  spotify = (await createSubscription({ name: "Spotify Premium", kind: "subscription", amountMinor: 10_000, nextDueOn: "2026-12-10", trialEndsOn: "2026-12-10" })).id;
  domain = (await createSubscription({ name: "Domain yourdomain.dev", kind: "subscription", amountMinor: 85_000, cycle: "yearly", nextDueOn: "2027-03-14" })).id;
});

describe("bank SMS matching", () => {
  it("marks Netflix paid from the CIB SMS, flags the new price and keeps it out of day-to-day spending", async () => {
    const before = await moneySummary();
    const r = await ingestSms({ ...purchase("NETFLIX.COM", "260.00", "01/12 05:02"), receivedAt: "2026-12-01T03:02:00Z" });
    expect(r.status).toBe("parsed");

    const sub = await getSubscription(netflix);
    expect(sub).toMatchObject({ nextDueOn: "2027-01-01", lastChargedMinor: 26_000, lastPaidOn: "2026-12-01", amountMinor: 24_000 });
    expect(await listPayments(netflix)).toEqual([expect.objectContaining({ transactionId: r.transactionId, amountMinor: 26_000, paidOn: "2026-12-01", dueOn: "2026-12-01", matched: true })]);
    // The bill is already set aside as a fixed bill, so the charge is not variable spending.
    expect((await moneySummary()).spentMinor).toBe(before.spentMinor);
    expect((await getTransaction(r.transactionId!)).categoryId).toBe(subsCategory);
  });

  it("does not match a shop whose name only contains the merchant text, or a far-off amount", async () => {
    await ingestSms({ ...purchase("SWEETS ZAMALEK", "690.00", "08/12 11:00"), receivedAt: "2026-12-08T09:00:00Z" });
    await ingestSms({ ...purchase("WE", "1,500.00", "08/12 11:05"), receivedAt: "2026-12-08T09:05:00Z" });
    expect((await getSubscription(internet)).nextDueOn).toBe("2026-12-11");
  });

  it("links the SMS to a payment you already marked by hand instead of paying twice", async () => {
    await markPaid(internet, { paidOn: "2026-12-08" });
    expect((await getSubscription(internet)).nextDueOn).toBe("2027-01-11");
    const r = await ingestSms({ ...purchase("WE", "690.00", "08/12 12:10"), receivedAt: "2026-12-08T10:10:00Z" });
    const payments = await listPayments(internet);
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ transactionId: r.transactionId, matched: true });
    expect((await getSubscription(internet)).nextDueOn).toBe("2027-01-11");
  });

  it("updates the price after Update amount", async () => {
    const sub = await updateSubscription(netflix, { amountMinor: 26_000 });
    expect(sub).toMatchObject({ amountMinor: 26_000, lastChargedMinor: null });
  });
});

describe("mark as paid", () => {
  it("adds a cash bill as an expense and takes the amount as the next estimate", async () => {
    const pay = await markPaid(electricity, { amountMinor: 61_000, recordTransaction: true });
    expect(pay.transactionId).not.toBeNull();
    const tx = await getTransaction(pay.transactionId!);
    expect(tx).toMatchObject({ accountId: cash, amountMinor: 61_000, merchant: "Electricity", direction: "out" });
    expect(await getSubscription(electricity)).toMatchObject({ amountMinor: 61_000, lastChargedMinor: null, nextDueOn: "2027-01-15" });
  });

  it("undoes the latest payment back to the due date it covered", async () => {
    const [latest] = await listPayments(electricity);
    const sub = await undoPayment(electricity, latest!.id);
    expect(sub.nextDueOn).toBe("2026-12-15");
    expect(await listPayments(electricity)).toHaveLength(0);
  });

  it("refuses a payment dated in the future", async () => {
    await expect(markPaid(icloud, { paidOn: "2026-12-20" })).rejects.toThrow("future");
  });
});

describe("totals and calendar", () => {
  it("adds up the month, the year and the next 30 days", async () => {
    const o = await subscriptionsOverview(30);
    // Monthly: 690 + 610 (electricity's last estimate) + 260 + 50 + 100 = 1,710, plus the domain 850 / 12 = 70.83
    expect(o.activeCount).toBe(6);
    expect(o.monthlyTotalMinor).toBe(171_000 + 7_083);
    expect(o.yearlyTotalMinor).toBe(171_000 * 12 + 85_000);
    // Electricity 15 Dec, Spotify 10 Dec, iCloud 21 Dec, Netflix 1 Jan, Internet 11 Jan is past 7 Jan
    expect(o.upcoming.map((u) => u.subscriptionId)).toEqual([spotify, electricity, icloud, netflix]);
    expect(o.next30).toEqual({ totalMinor: 10_000 + 61_000 + 5_000 + 26_000, count: 4 });
    expect(o.paidThisMonth).toMatchObject({ totalMinor: 26_000 + 69_000, count: 2, matchedCount: 2 });
  });

  it("marks due and paid days in the month", async () => {
    const { states, names } = await subscriptionCalendar("2026-12-01");
    expect(states["2026-12-01"]).toBe("paid");
    expect(states["2026-12-15"]).toBe("due");
    expect(names["2026-12-21"]).toEqual(["iCloud+ 50 GB due"]);
    expect(states["2026-12-11"]).toBeUndefined(); // paid early on the 8th, next due in January
  });

  it("resumes a paused item from the next due date ahead", async () => {
    await updateSubscription(domain, { status: "paused", nextDueOn: "2026-03-14" });
    const sub = await updateSubscription(domain, { status: "active" });
    expect(sub.nextDueOn).toBe("2027-03-14");
  });
});

describe("daily alerts", () => {
  it("sends the trial and due-soon reminders once", async () => {
    const db = await (await import("@/db")).getDb();
    await db.update(schema.subscriptions).set({ nextDueOn: "2026-12-11" }).where(eq(schema.subscriptions.id, icloud));
    expect(await sendSubscriptionAlerts()).toEqual({ due: 1, trials: 1, sent: 0 }); // no devices registered
    expect(await sendSubscriptionAlerts()).toEqual({ due: 0, trials: 0, sent: 0 });
  });
});
