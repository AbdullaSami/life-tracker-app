import { beforeAll, describe, expect, it } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import {
  closeOwed,
  createAccount,
  createCategory,
  createTransaction,
  deleteTransaction,
  getOwed,
  getTransaction,
  listOwed,
  listTransactionHistory,
  moneySummary,
  removeOwed,
  setOwed,
  undoTransactionChange,
} from "./index";

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 10)).toISOString(); // December 2026

let wallet: string, eating: string, settling: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  wallet = (await createAccount({ name: "Savings account", kind: "bank" })).id;
  eating = (await createCategory({ name: "Eating out" })).id;
  settling = (await createCategory({ name: "settles expenses", kind: "income", settlesExpenses: true })).id;
});

const expense = (amountMinor: number, day: number, merchant: string) => createTransaction({ accountId: wallet, direction: "out", amountMinor, categoryId: eating, merchant, occurredAt: at(day) });
const payBack = (amountMinor: number, day: number, merchant: string, settlesTransactionId: string) =>
  createTransaction({ accountId: wallet, direction: "in", amountMinor, categoryId: settling, merchant, settlesTransactionId, occurredAt: at(day) });

describe("owed to me", () => {
  it("lists an expense money came back for, unmarked, until you say how much is owed", async () => {
    const dinner = await expense(85_000, 12, "HUNGER STATION MALL");
    await payBack(21_250, 12, "Islam", dinner.id);
    await payBack(21_250, 13, "Ahmed", dinner.id);

    const before = await listOwed();
    expect(before.open).toHaveLength(0);
    expect(before.unmarked).toHaveLength(1);
    expect(before.unmarked[0]).toMatchObject({ owedBy: null, owedMinor: null, status: null, paidBackMinor: 42_500, remainingMinor: 0 });
    expect(before.unmarked[0]!.paybacks.map((p) => p.merchant)).toEqual(["Islam", "Ahmed"]);

    // Three friends owe 212.50 each; two paid
    const item = await setOwed(dinner.id, { owedBy: "Islam, Ahmed, Omar", amountMinor: 63_750 });
    expect(item).toMatchObject({ status: "open", owedMinor: 63_750, paidBackMinor: 42_500, remainingMinor: 21_250, remainingBaseMinor: 21_250 });

    const after = await listOwed();
    expect(after.unmarked).toHaveLength(0);
    expect(after.open.map((i) => i.expense.id)).toEqual([dinner.id]);
    expect(after.totalRemainingMinor).toBe(21_250);

    // Marking changed nothing about the expense or what was spent
    expect((await getTransaction(dinner.id)).amountMinor).toBe(85_000);
  });

  it("counts a new pay-back, and moves it to closed once it covers what is owed", async () => {
    const taxi = await expense(31_500, 13, "Taxi");
    await setOwed(taxi.id, { owedBy: "Ahmed", amountMinor: 20_000 });
    expect((await listOwed()).open.map((i) => i.expense.id)).toContain(taxi.id);

    await payBack(20_000, 14, "Ahmed", taxi.id);
    const now = await getOwed(taxi.id);
    expect(now).toMatchObject({ status: "paid", remainingMinor: 0 });
    const list = await listOwed();
    expect(list.open.map((i) => i.expense.id)).not.toContain(taxi.id);
    expect(list.closed.map((i) => i.expense.id)).toContain(taxi.id);
  });

  it("settles or forgives by hand, and opens again", async () => {
    const lunch = await expense(30_000, 15, "Lunch");
    await setOwed(lunch.id, { owedBy: "Sara", amountMinor: 15_000 });

    const forgiven = await closeOwed(lunch.id, { closed: "forgiven" });
    expect(forgiven).toMatchObject({ status: "forgiven", remainingMinor: 0 });
    expect(forgiven.closedAt).not.toBeNull();
    expect((await listOwed()).closed.find((i) => i.expense.id === lunch.id)?.status).toBe("forgiven");

    // Changing who owes keeps it closed
    expect((await setOwed(lunch.id, { owedBy: "Sara M.", amountMinor: 15_000 })).status).toBe("forgiven");

    const reopened = await closeOwed(lunch.id, { closed: null });
    expect(reopened).toMatchObject({ status: "open", remainingMinor: 15_000, closedAt: null });

    expect((await closeOwed(lunch.id, { closed: "settled" })).status).toBe("settled");
  });

  it("refuses money that isn't an expense, more than the expense, or closing what was never marked", async () => {
    const coffee = await expense(5_000, 16, "Coffee");
    await expect(setOwed(coffee.id, { owedBy: "Omar", amountMinor: 6_000 })).rejects.toThrow(/more than the expense/);
    await expect(closeOwed(coffee.id, { closed: "settled" })).rejects.toThrow(/who owes you/);
    const income = await createTransaction({ accountId: wallet, direction: "in", amountMinor: 5_000, occurredAt: at(16) });
    await expect(setOwed(income.id, { owedBy: "Omar", amountMinor: 1_000 })).rejects.toThrow(/Only an expense/);
    await expect(setOwed(coffee.id, { owedBy: "  ", amountMinor: 1_000 })).rejects.toThrow();
  });

  it("hides a deleted expense, and brings it back with the expense", async () => {
    const tickets = await expense(40_000, 17, "Cinema");
    await setOwed(tickets.id, { owedBy: "Mona", amountMinor: 20_000 });
    await deleteTransaction(tickets.id, "dashboard");
    expect((await listOwed()).open.map((i) => i.expense.id)).not.toContain(tickets.id);

    const del = (await listTransactionHistory(tickets.id)).find((c) => c.action === "delete")!;
    await undoTransactionChange(del.id, "dashboard");
    expect((await listOwed()).open.find((i) => i.expense.id === tickets.id)?.owedBy).toBe("Mona");
  });

  it("removing the mark leaves the expense and its pay-backs alone", async () => {
    const gift = await expense(60_000, 18, "Gift");
    const back = await payBack(30_000, 19, "Nour", gift.id);
    await setOwed(gift.id, { owedBy: "Nour", amountMinor: 30_000 });
    await removeOwed(gift.id);
    expect((await getTransaction(back.id)).settlesTransactionId).toBe(gift.id);
    // Money still came back for it, so it is listed as not marked again
    expect((await listOwed()).unmarked.map((i) => i.expense.id)).toContain(gift.id);
  });

  it("leaves Spent and Income as they were", async () => {
    const m = await moneySummary("2026-12-01");
    // Every expense counts in Spent once (the cinema was deleted and restored), whether or not someone owes you for it
    expect(m.spentMinor).toBe(85_000 + 31_500 + 30_000 + 5_000 + 40_000 + 60_000);
  });
});
