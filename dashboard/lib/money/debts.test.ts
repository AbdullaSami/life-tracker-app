import { beforeAll, describe, expect, it } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import {
  borrowMore,
  createAccount,
  createCategory,
  createDebt,
  deleteTransaction,
  getAccount,
  getDebt,
  getTransaction,
  listDebts,
  listSettleableExpenses,
  listTransactionHistory,
  moneySummary,
  removeDebt,
  repayDebt,
  setOwed,
  undoTransactionChange,
  updateDebt,
  updateTransaction,
} from "./index";

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 10)).toISOString(); // December 2026

let cash: string, savings: string, usd: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  cash = (await createAccount({ name: "Cash", kind: "cash" })).id;
  savings = (await createAccount({ name: "Savings", kind: "bank", isSavings: true })).id;
  usd = (await createAccount({ name: "Dollars", kind: "wallet", currency: "USD" })).id;
  await createCategory({ name: "Salary", kind: "income" });
});

describe("I owe", () => {
  it("borrowing raises the balance without counting as income or saved, and paying back is never spending", async () => {
    const loan = await createDebt({ lender: "Omar", amountMinor: 300_000, accountId: savings, occurredAt: at(5) });
    expect(loan).toMatchObject({ lender: "Omar", currency: "EGP", borrowedMinor: 300_000, repaidMinor: 0, remainingMinor: 300_000, remainingBaseMinor: 300_000, status: "open" });
    expect((await getAccount(savings)).balanceMinor).toBe(300_000);

    let s = await moneySummary("2026-12-01");
    expect(s).toMatchObject({ incomeMinor: 0, spentMinor: 0, savedMinor: 0 });

    const after = await repayDebt(loan.id, { amountMinor: 100_000, accountId: savings, occurredAt: at(10) });
    expect(after).toMatchObject({ repaidMinor: 100_000, remainingMinor: 200_000, status: "open" });
    expect((await getAccount(savings)).balanceMinor).toBe(200_000);
    s = await moneySummary("2026-12-01");
    expect(s).toMatchObject({ incomeMinor: 0, spentMinor: 0, savedMinor: 0 });

    // A repayment is not an expense someone else can owe you for
    expect((await listSettleableExpenses()).map((e) => e.id)).not.toContain(after.repayments[0]!.id);
    await expect(setOwed(after.repayments[0]!.id, { owedBy: "Ali", amountMinor: 100 })).rejects.toThrow(/loan/);

    const tx = await getTransaction(after.borrows[0]!.id);
    expect(tx).toMatchObject({ direction: "in", merchant: "Omar", debtId: loan.id });
  });

  it("lists what is still owed per loan and per person, and closes when paid back", async () => {
    const a = await createDebt({ lender: "Sara", amountMinor: 50_000, accountId: cash, occurredAt: at(6) });
    await borrowMore(a.id, { amountMinor: 20_000, accountId: cash, occurredAt: at(7) });
    const b = await createDebt({ lender: "sara ", amountMinor: 10_000, accountId: cash, occurredAt: at(8) });

    let o = await listDebts();
    const sara = o.people.find((p) => p.lender.toLowerCase() === "sara")!;
    expect(sara).toMatchObject({ remainingBaseMinor: 80_000, count: 2 });
    expect(o.open.map((x) => x.id)).toEqual(expect.arrayContaining([a.id, b.id]));

    const paid = await repayDebt(b.id, { amountMinor: 10_000, accountId: cash, occurredAt: at(9) });
    expect(paid.status).toBe("repaid");
    o = await listDebts();
    expect(o.closed.map((x) => x.id)).toContain(b.id);
    expect(o.open.map((x) => x.id)).not.toContain(b.id);
  });

  it("settles or forgives by hand, and a full repayment drops a settled mark", async () => {
    const loan = await createDebt({ lender: "Ali", amountMinor: 40_000, accountId: cash, occurredAt: at(11) });
    expect((await updateDebt(loan.id, { closed: "forgiven" })).status).toBe("forgiven");
    await expect(repayDebt(loan.id, { amountMinor: 1_000, accountId: cash })).rejects.toThrow(/Open it again/);
    expect((await updateDebt(loan.id, { closed: "settled" })).status).toBe("settled");
    const back = await repayDebt(loan.id, { amountMinor: 40_000, accountId: cash, occurredAt: at(12) });
    expect(back).toMatchObject({ status: "repaid", closedAt: null });
    expect((await updateDebt(loan.id, { lender: "Ali Hassan", note: "Phone" })).lender).toBe("Ali Hassan");
  });

  it("keeps money in the loan's currency", async () => {
    const loan = await createDebt({ lender: "Mona", amountMinor: 10_000, accountId: cash });
    await expect(repayDebt(loan.id, { amountMinor: 1_000, accountId: usd })).rejects.toThrow(/EGP/);
  });

  it("history keeps the loan link through delete and restore; a transfer loses it", async () => {
    const loan = await createDebt({ lender: "Karim", amountMinor: 25_000, accountId: cash, occurredAt: at(14) });
    const repay = (await repayDebt(loan.id, { amountMinor: 5_000, accountId: cash, occurredAt: at(15) })).repayments[0]!;
    await deleteTransaction(repay.id, "dashboard");
    expect((await getDebt(loan.id)).repaidMinor).toBe(0);
    const [del] = await listTransactionHistory(repay.id);
    await undoTransactionChange(del!.id, "dashboard");
    expect((await getTransaction(repay.id)).debtId).toBe(loan.id);
    expect((await getDebt(loan.id)).repaidMinor).toBe(5_000);

    const moved = await updateTransaction(repay.id, { direction: "transfer", transferAccountId: savings }, "dashboard");
    expect(moved.debtId).toBeNull();
  });

  it("removing a loan removes the money it recorded", async () => {
    const before = (await getAccount(cash)).balanceMinor;
    const loan = await createDebt({ lender: "Mistake", amountMinor: 99_000, accountId: cash });
    expect((await getAccount(cash)).balanceMinor).toBe(before + 99_000);
    await removeDebt(loan.id);
    expect((await getAccount(cash)).balanceMinor).toBe(before);
    await expect(getDebt(loan.id)).rejects.toThrow();
  });
});
