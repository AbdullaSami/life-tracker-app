import { beforeAll, describe, expect, it } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import {
  createAccount,
  createCategory,
  createTransaction,
  deleteTransaction,
  getTransaction,
  listSettleableExpenses,
  listTransactions,
  moneySummary,
  updateCategory,
  updateTransaction,
} from "./index";

const at = (day: number) => new Date(Date.UTC(2026, 8, day, 10)).toISOString(); // September 2026

let cib: string, food: string, salary: string, settling: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  cib = (await createAccount({ name: "CIB current", kind: "bank", last4: "4417" })).id;
  food = (await createCategory({ name: "Food" })).id;
  salary = (await createCategory({ name: "Salary", kind: "income" })).id;
  settling = (await createCategory({ name: "Settling an account or an invoice", kind: "income", settlesExpenses: true })).id;
});

describe("settling an expense", () => {
  it("only an income category can settle expenses", async () => {
    const c = await createCategory({ name: "Groceries", settlesExpenses: true });
    expect(c.settlesExpenses).toBe(false); // an expense category never settles
    await expect(updateCategory(c.id, { settlesExpenses: true })).rejects.toThrow(/income category/);
  });

  it("links a pay-back to the expense, and the expense shows what came back, in parts", async () => {
    const dinner = await createTransaction({ accountId: cib, direction: "out", amountMinor: 120_000, categoryId: food, merchant: "Dinner with Omar", occurredAt: at(3) });
    expect(dinner.paidBackMinor).toBe(0);

    const part1 = await createTransaction({ accountId: cib, direction: "in", amountMinor: 50_000, categoryId: settling, merchant: "Omar", settlesTransactionId: dinner.id, occurredAt: at(5) });
    expect(part1.settlesTransactionId).toBe(dinner.id);
    expect(part1.settles).toMatchObject({ id: dinner.id, merchant: "Dinner with Omar", amountMinor: 120_000, currency: "EGP" });
    expect((await getTransaction(dinner.id)).paidBackMinor).toBe(50_000);

    // Still open: it stays in the picker until it is paid back in full
    expect((await listSettleableExpenses()).map((t) => t.id)).toContain(dinner.id);

    await createTransaction({ accountId: cib, direction: "in", amountMinor: 70_000, categoryId: settling, merchant: "Omar", settlesTransactionId: dinner.id, occurredAt: at(9) });
    const page = await listTransactions({ month: "2026-09" });
    expect(page.items.find((t) => t.id === dinner.id)?.paidBackMinor).toBe(120_000);
    expect(page.items.filter((t) => t.settlesTransactionId === dinner.id)).toHaveLength(2);

    // Paid back in full: out of the picker, unless it is the one this income already points at
    expect((await listSettleableExpenses()).map((t) => t.id)).not.toContain(dinner.id);
    expect((await listSettleableExpenses({ include: dinner.id })).map((t) => t.id)).toContain(dinner.id);
  });

  it("refuses a link from income in another category, or to money that isn't an expense", async () => {
    const taxi = await createTransaction({ accountId: cib, direction: "out", amountMinor: 20_000, categoryId: food, occurredAt: at(10) });
    await expect(createTransaction({ accountId: cib, direction: "in", amountMinor: 20_000, categoryId: salary, settlesTransactionId: taxi.id, occurredAt: at(11) })).rejects.toThrow(/settles expenses/);
    const pay = await createTransaction({ accountId: cib, direction: "in", amountMinor: 900_000, categoryId: salary, occurredAt: at(1) });
    await expect(createTransaction({ accountId: cib, direction: "in", amountMinor: 20_000, categoryId: settling, settlesTransactionId: pay.id, occurredAt: at(11) })).rejects.toThrow(/Pick an expense/);
  });

  it("drops the link when the income moves to another category, and when the expense is deleted", async () => {
    const tickets = await createTransaction({ accountId: cib, direction: "out", amountMinor: 40_000, categoryId: food, occurredAt: at(12) });
    const back = await createTransaction({ accountId: cib, direction: "in", amountMinor: 40_000, categoryId: settling, settlesTransactionId: tickets.id, occurredAt: at(13) });

    const kept = await updateTransaction(back.id, { note: "Sara paid her ticket" });
    expect(kept.settlesTransactionId).toBe(tickets.id);

    const moved = await updateTransaction(back.id, { categoryId: salary });
    expect(moved.settlesTransactionId).toBeNull();
    expect((await getTransaction(tickets.id)).paidBackMinor).toBe(0);

    const again = await updateTransaction(back.id, { categoryId: settling, settlesTransactionId: tickets.id });
    expect(again.settlesTransactionId).toBe(tickets.id);
    await deleteTransaction(tickets.id);
    expect((await getTransaction(back.id)).settlesTransactionId).toBeNull();
  });

  it("keeps the expense in Spent, and never counts a pay-back as income, linked or not", async () => {
    const m = await moneySummary("2026-09-01");
    // Expenses: dinner 1,200 + taxi 200 (tickets deleted). Income: salary 9,000 only; the pay-backs
    // (500 + 700 linked to the dinner, 400 whose expense was deleted) settle expenses, so they are not income.
    expect(m.spentMinor).toBe(140_000);
    expect(m.incomeMinor).toBe(900_000);
  });

  it("counts new salary as income, but not new money filed as settling an expense", async () => {
    const before = (await moneySummary("2026-09-01")).incomeMinor;
    await createTransaction({ accountId: cib, direction: "in", amountMinor: 30_000, categoryId: settling, merchant: "Omar", occurredAt: at(20) });
    expect((await moneySummary("2026-09-01")).incomeMinor).toBe(before);
    await createTransaction({ accountId: cib, direction: "in", amountMinor: 60_000, categoryId: salary, occurredAt: at(21) });
    expect((await moneySummary("2026-09-01")).incomeMinor).toBe(before + 60_000);
  });
});
