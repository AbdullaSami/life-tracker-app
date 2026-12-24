import { beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import {
  createAccount,
  createCategory,
  createSavingsGoal,
  createTransaction,
  createQuickExpense,
  deleteAccount,
  exportTransactionsCsv,
  getAccount,
  listTransactions,
  moneySummary,
  safeToSpend,
  setBudget,
  budgetsForMonth,
  updateAccount,
  updateTransaction,
} from "./index";

// The handoff's sample month: 8 December 2026, Cairo.
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-08T10:00:00Z"));

const at = (day: number, hh = 12) => new Date(Date.UTC(2026, 11, day, hh - 2)).toISOString(); // Cairo is UTC+2

let cib: string, nbeSavings: string, cash: string;
let food: string, eatingOut: string, transport: string, bills: string, salary: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  cib = (await createAccount({ name: "CIB current", kind: "bank", number: "1234 5678 9012 4417", openingBalanceMinor: 500_000 })).id;
  nbeSavings = (await createAccount({ name: "NBE savings", kind: "bank", last4: "0921", isSavings: true })).id;
  cash = (await createAccount({ name: "Cash", kind: "cash" })).id;
  food = (await createCategory({ name: "Food & groceries" })).id;
  eatingOut = (await createCategory({ name: "Eating out" })).id;
  transport = (await createCategory({ name: "Transport" })).id;
  bills = (await createCategory({ name: "Bills & internet", isFixed: true })).id;
  salary = (await createCategory({ name: "Salary", kind: "income" })).id;

  // Income, a fixed bill, a savings transfer
  await createTransaction({ accountId: cib, direction: "in", amountMinor: 1_400_000, categoryId: salary, merchant: "Salary, Splendid Ads", occurredAt: at(7) });
  await createTransaction({ accountId: cib, direction: "out", amountMinor: 69_000, categoryId: bills, merchant: "WE", occurredAt: at(2) });
  await createTransaction({ accountId: cib, direction: "transfer", amountMinor: 200_000, transferAccountId: nbeSavings, occurredAt: at(6, 10) });

  // Variable spending: 300, 250, 1650, 200, 300, 1600, 300 on Dec 1..7 = 4,600 (over on the 3rd and 6th)
  const spend: [number, number, string, string][] = [
    [1, 30_000, food, "Carrefour Maadi"],
    [2, 25_000, transport, "Uber"],
    [3, 110_000, eatingOut, "Talabat"],
    [3, 55_000, food, "Carrefour Maadi"],
    [4, 20_000, transport, "Uber"],
    [5, 30_000, food, "Carrefour Maadi"],
    [6, 160_000, food, "Carrefour Maadi"],
    [7, 30_000, transport, "Uber"],
  ];
  for (const [day, amountMinor, categoryId, merchant] of spend) {
    await createTransaction({ accountId: day % 2 ? cib : cash, direction: "out", amountMinor, categoryId, merchant, occurredAt: at(day) });
  }
  // Last month (for the 3-month average) and today
  await createTransaction({ accountId: cib, direction: "out", amountMinor: 90_000, categoryId: eatingOut, merchant: "Talabat", occurredAt: new Date(Date.UTC(2026, 10, 20, 10)).toISOString() });
  await createTransaction({ accountId: cash, direction: "out", amountMinor: 6_500, categoryId: eatingOut, merchant: "Koshary El Tahrir", occurredAt: at(8, 11) });

  await setBudget({ month: "2026-12-01", categoryId: null, amountMinor: 1_200_000 });
  await setBudget({ month: "2026-11-01", categoryId: eatingOut, amountMinor: 120_000 }); // carries into December
  await setBudget({ month: "2026-12-01", categoryId: food, amountMinor: 350_000 });
  await createSavingsGoal({ name: "Emergency fund", targetMinor: 6_000_000, savedMinor: 1_800_000, monthlyMinor: 200_000 });
});

describe("safe to spend", () => {
  it("spreads what is left over the days left (the manual WE bill counts as spent), over on 2, 3, 6 and 7 Dec", async () => {
    const s = await safeToSpend();
    expect(s.today).toBe("2026-12-08");
    expect(s.spendableMinor).toBe(1_200_000);
    expect(s.remainingMinor).toBe(671_000); // 12,000 − 5,290 spent (incl. the 690 bill)
    expect(s.daysLeft).toBe(24);
    expect(Math.floor(s.allowanceMinor / 100)).toBe(279);
    expect(s.overDays).toEqual(["2026-12-02", "2026-12-03", "2026-12-06", "2026-12-07"]);
    expect(s.spentTodayMinor).toBe(6_500);
  });
});

describe("monthly summary", () => {
  it("separates income, variable spending, fixed bills and savings", async () => {
    const m = await moneySummary("2026-12-01");
    expect(m.incomeMinor).toBe(1_400_000);
    expect(m.spentMinor).toBe(535_500); // 4,600 + today's 65 + the 690 WE bill (unmatched, so it counts); the transfer is excluded
    expect(m.savedMinor).toBe(200_000);
    expect(m.savingRatePercent).toBe(14);
    expect(m.topMerchants[0]).toMatchObject({ merchant: "Carrefour Maadi", spentMinor: 275_000, count: 4 });
  });
  it("uses budgets carried forward and flags categories at 80% or more", async () => {
    const m = await moneySummary("2026-12-01");
    const eat = m.byCategory.find((c) => c.name === "Eating out")!;
    expect(eat.budgetMinor).toBe(120_000);
    expect(eat.budgetPercent).toBe(97); // 1,165 of 1,200
    expect(eat.averageMinor).toBe(30_000); // 900 over the 3 previous months
    expect(m.budgetAlerts.map((a) => a.name)).toEqual(["Eating out"]);
    const budgets = await budgetsForMonth("2027-01-01");
    expect(budgets).toHaveLength(3);
  });
});

describe("accounts", () => {
  it("encrypts the number, shows it masked and tracks the balance", async () => {
    const a = await getAccount(cib);
    expect(a.numberMasked).toBe("•••• 4417");
    expect(JSON.stringify(a)).not.toContain("5678");
    // 5,000 opening + 14,000 − 690 − 2,000 transfer − (300 + 1,100 + 300 + 300 ... on odd days) − 900 last month
    expect(a.balanceMinor).toBe(500_000 + 1_400_000 - 69_000 - 200_000 - (30_000 + 110_000 + 55_000 + 30_000 + 30_000) - 90_000);
    expect((await getAccount(nbeSavings)).balanceMinor).toBe(200_000);
  });
  it("PATCH changes only what is sent", async () => {
    const a = await updateAccount(nbeSavings, { name: "NBE savings account" });
    expect(a.currency).toBe("EGP");
    expect(a.isSavings).toBe(true);
  });
  it("archives instead of deleting an account with transactions", async () => {
    expect(await deleteAccount(cash)).toEqual({ archived: true });
    const empty = await createAccount({ name: "Old wallet", kind: "wallet" });
    expect(await deleteAccount(empty.id)).toEqual({ archived: false });
  });
});

describe("transactions", () => {
  it("lists newest first with cursor paging and filters", async () => {
    const first = await listTransactions({ limit: 5, month: "2026-12" });
    expect(first.items).toHaveLength(5);
    expect(first.items[0]!.merchant).toBe("Koshary El Tahrir");
    const second = await listTransactions({ limit: 50, month: "2026-12", cursor: first.nextCursor! });
    expect(first.items.length + second.items.length).toBe(12);
    expect(second.nextCursor).toBeNull();
    const search = await listTransactions({ q: "carrefour", limit: 50 });
    expect(search.items).toHaveLength(4);
  });
  it("rejects a transfer to the same account and clears the category on transfers", async () => {
    await expect(createTransaction({ accountId: cib, direction: "transfer", amountMinor: 1, transferAccountId: cib })).rejects.toThrow(/different/);
    const tx = (await listTransactions({ q: "Uber", limit: 1 })).items[0]!;
    const moved = await updateTransaction(tx.id, { direction: "transfer", transferAccountId: nbeSavings });
    expect(moved.categoryId).toBeNull();
    await updateTransaction(tx.id, { direction: "out", transferAccountId: null, categoryId: transport });
  });
  it("logs a dictated cash expense from the Shortcut", async () => {
    await updateAccount(cash, { archived: false });
    const tx = await createQuickExpense({ amount: "1,250.50", note: "Groceries" });
    expect(tx).toMatchObject({ amountMinor: 125_050, source: "shortcut", direction: "out", accountId: cash });
  });
  it("exports CSV with signs and guards against formula injection", async () => {
    await createTransaction({ accountId: cib, direction: "out", amountMinor: 100, merchant: "=HYPERLINK(1)", occurredAt: at(8, 9) });
    const csv = await exportTransactionsCsv({ month: "2026-12" });
    expect(csv.split("\r\n")[0]).toContain("Date,Type,Amount");
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain("2026-12-07 12:00,in,14000,EGP");
    expect(csv).toContain(",out,-1,EGP,-1,'=HYPERLINK(1)");
  });
});

describe("net saved", () => {
  // January 2027, with accounts of its own, so the December figures above stay as they are.
  const jan = (day: number, hh = 12) => new Date(Date.UTC(2027, 0, day, hh - 2)).toISOString();

  it("counts money into savings minus money out of savings, and skips what you mark as not savings", async () => {
    const wallet = (await createAccount({ name: "Jan cash", kind: "cash" })).id;
    const checking = (await createAccount({ name: "CIB checking", kind: "bank" })).id;
    const savings = (await createAccount({ name: "CIB savings", kind: "bank", isSavings: true })).id;
    const other = (await createAccount({ name: "Second savings", kind: "bank", isSavings: true })).id;

    // 32,352 in cash, into checking, 20,000 back to cash, 1,352 to savings: only the 1,352 is saved
    await createTransaction({ accountId: wallet, direction: "in", amountMinor: 3_235_200, categoryId: salary, occurredAt: jan(2) });
    await createTransaction({ accountId: wallet, direction: "transfer", amountMinor: 3_235_200, transferAccountId: checking, occurredAt: jan(2, 13) });
    await createTransaction({ accountId: checking, direction: "transfer", amountMinor: 2_000_000, transferAccountId: wallet, occurredAt: jan(2, 14) });
    await createTransaction({ accountId: checking, direction: "transfer", amountMinor: 135_200, transferAccountId: savings, occurredAt: jan(2, 15) });
    expect((await moneySummary("2027-01-01")).savedMinor).toBe(135_200);

    // Income straight into savings counts; money between two savings accounts doesn't
    await createTransaction({ accountId: savings, direction: "in", amountMinor: 700_000, occurredAt: jan(3) });
    await createTransaction({ accountId: savings, direction: "transfer", amountMinor: 50_000, transferAccountId: other, occurredAt: jan(3, 13) });
    // Money out of savings comes off: an expense, and a transfer back to cash
    await createTransaction({ accountId: savings, direction: "out", amountMinor: 30_000, occurredAt: jan(4) });
    await createTransaction({ accountId: savings, direction: "transfer", amountMinor: 100_000, transferAccountId: wallet, occurredAt: jan(4, 13) });
    expect((await moneySummary("2027-01-01")).savedMinor).toBe(135_200 + 700_000 - 30_000 - 100_000);

    // Marked as not savings: money parked in savings and taken out again changes nothing
    const parked = await createTransaction({ accountId: checking, direction: "transfer", amountMinor: 500_000, transferAccountId: savings, countsAsSavings: false, occurredAt: jan(5) });
    expect(parked.countsAsSavings).toBe(false);
    await createTransaction({ accountId: savings, direction: "transfer", amountMinor: 500_000, transferAccountId: checking, countsAsSavings: false, occurredAt: jan(5, 13) });
    const m = await moneySummary("2027-01-01");
    expect(m.savedMinor).toBe(705_200);
    expect(m.savingRatePercent).toBe(22); // 7,052 of 32,352 income

    // Turning it on later counts it
    const on = await updateTransaction(parked.id, { countsAsSavings: true });
    expect(on.countsAsSavings).toBe(true);
    expect((await moneySummary("2027-01-01")).savedMinor).toBe(1_205_200);
    // Other edits keep the choice
    const off = await updateTransaction(parked.id, { countsAsSavings: false });
    expect((await updateTransaction(off.id, { note: "Parked" })).countsAsSavings).toBe(false);
  });

  it("goes below zero when more left savings than came in", async () => {
    const savings = (await createAccount({ name: "Feb savings", kind: "bank", isSavings: true })).id;
    const wallet = (await createAccount({ name: "Feb cash", kind: "cash" })).id;
    await createTransaction({ accountId: savings, direction: "transfer", amountMinor: 40_000, transferAccountId: wallet, occurredAt: new Date(Date.UTC(2027, 1, 3, 10)).toISOString() });
    const m = await moneySummary("2027-02-01");
    expect(m.savedMinor).toBe(-40_000);
    expect(m.savingRatePercent).toBe(0);
  });

  it("counts a savings account's opening balance once, in the month you set it", async () => {
    // Your example: 2,000 set aside in April, nothing saved in May but 1,000 spent: May is −1,000
    vi.setSystemTime(new Date("2027-04-10T10:00:00Z"));
    const box = (await createAccount({ name: "Apr savings", kind: "bank", isSavings: true, openingBalanceMinor: 200_000 })).id;
    expect((await moneySummary("2027-04-01")).savedMinor).toBe(200_000);
    vi.setSystemTime(new Date("2027-05-05T10:00:00Z"));
    await createTransaction({ accountId: box, direction: "out", amountMinor: 100_000, occurredAt: new Date().toISOString() });
    expect((await moneySummary("2027-05-01")).savedMinor).toBe(-100_000);
    expect((await moneySummary("2027-04-01")).savedMinor).toBe(200_000); // April keeps its opening balance
    // Setting the opening balance again counts the difference in the month you change it
    await updateAccount(box, { openingBalanceMinor: 300_000 });
    expect((await moneySummary("2027-05-01")).savedMinor).toBe(0);
    await updateAccount(box, { name: "Renamed" }); // other edits change nothing
    expect((await moneySummary("2027-05-01")).savedMinor).toBe(0);
  });

  it("adds up December the way you described it", async () => {
    // Opening balance 170,000, then −8,000, +7,000, +32,352, −200,000 = 1,352 left, then 1,352 moved to another account = 0
    vi.setSystemTime(new Date("2027-06-01T08:00:00Z"));
    const acct = (await createAccount({ name: "Jun savings", kind: "bank", isSavings: true, openingBalanceMinor: 17_000_000 })).id;
    const cashJun = (await createAccount({ name: "Jun cash", kind: "cash" })).id;
    const jun = (day: number) => new Date(Date.UTC(2027, 5, day, 10)).toISOString();
    await createTransaction({ accountId: acct, direction: "out", amountMinor: 800_000, occurredAt: jun(2) });
    await createTransaction({ accountId: acct, direction: "in", amountMinor: 700_000, occurredAt: jun(3) });
    await createTransaction({ accountId: cashJun, direction: "transfer", amountMinor: 3_235_200, transferAccountId: acct, occurredAt: jun(4) });
    await createTransaction({ accountId: acct, direction: "transfer", amountMinor: 20_000_000, transferAccountId: cashJun, occurredAt: jun(5) });
    expect((await moneySummary("2027-06-01")).savedMinor).toBe(135_200);
    await createTransaction({ accountId: acct, direction: "transfer", amountMinor: 135_200, transferAccountId: cashJun, occurredAt: jun(6) });
    expect((await moneySummary("2027-06-01")).savedMinor).toBe(0);
    vi.setSystemTime(new Date("2026-12-08T10:00:00Z"));
  });
});
