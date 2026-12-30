import { beforeAll, describe, expect, it } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import {
  createAccount,
  createCategory,
  createDebt,
  createTransaction,
  deleteTransaction,
  getAccount,
  getDebt,
  getOwed,
  getTransaction,
  linkOwedPayback,
  linkRepayment,
  listTransactionHistory,
  moneySummary,
  paybackCandidates,
  repaymentCandidates,
  setOwed,
  undoTransactionChange,
  unlinkOwedPayback,
  unlinkRepayment,
  updateDebt,
  updateTransaction,
} from "./index";

const at = (month: number, day: number) => new Date(Date.UTC(2026, month - 1, day, 10)).toISOString();

let cash: string, bank: string, savings: string, usd: string, eating: string, salary: string, settling: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  await db.insert(schema.exchangeRates).values({ currency: "USD", day: "2026-01-01", rateToBase: "50" });
  cash = (await createAccount({ name: "Cash", kind: "cash" })).id;
  bank = (await createAccount({ name: "Bank", kind: "bank" })).id;
  savings = (await createAccount({ name: "Savings", kind: "bank", isSavings: true })).id;
  usd = (await createAccount({ name: "Dollars", kind: "wallet", currency: "USD" })).id;
  eating = (await createCategory({ name: "Eating out" })).id;
  salary = (await createCategory({ name: "Salary", kind: "income" })).id;
  settling = (await createCategory({ name: "Settling an account", kind: "income", settlesExpenses: true })).id;
});

describe("I owe: paying back with money already recorded", () => {
  it("links an InstaPay already recorded instead of recording new money, so it is not spending and is not taken twice", async () => {
    const loan = await createDebt({ lender: "Omar", amountMinor: 200_000, accountId: cash, occurredAt: at(1, 2) });
    const instapay = await createTransaction({ accountId: bank, direction: "out", amountMinor: 150_000, merchant: "InstaPay Omar", occurredAt: at(1, 10) });
    const bankBefore = (await getAccount(bank)).balanceMinor;
    expect((await moneySummary("2026-01-01")).spentMinor).toBe(150_000);

    expect((await repaymentCandidates(loan.id)).map((x) => x.id)).toContain(instapay.id);
    const after = await linkRepayment(loan.id, { transactionId: instapay.id, amountMinor: 150_000 });
    expect(after).toMatchObject({ repaidMinor: 150_000, remainingMinor: 50_000, status: "open" });
    expect(after.repayments[0]).toMatchObject({ id: instapay.id, amountMinor: 150_000, totalMinor: 150_000, merchant: "InstaPay Omar" });
    expect((await getAccount(bank)).balanceMinor).toBe(bankBefore); // no new money recorded
    expect((await moneySummary("2026-01-01")).spentMinor).toBe(0);
    expect((await getTransaction(instapay.id)).linkAmountMinor).toBeNull();
    // On a loan now: not offered again
    expect((await repaymentCandidates(loan.id)).map((x) => x.id)).not.toContain(instapay.id);
  });

  it("links part of an expense: that part pays the loan back and the rest is still spending", async () => {
    const loan = await createDebt({ lender: "Sara", amountMinor: 100_000, accountId: cash, occurredAt: at(2, 1) });
    const tx = await createTransaction({ accountId: savings, direction: "out", amountMinor: 250_000, categoryId: eating, merchant: "Transfer", occurredAt: at(2, 5) });
    const before = await moneySummary("2026-02-01");
    expect(before.spentMinor).toBe(250_000);
    expect(before.savedMinor).toBe(-250_000);

    const after = await linkRepayment(loan.id, { transactionId: tx.id, amountMinor: 100_000 });
    expect(after).toMatchObject({ repaidMinor: 100_000, remainingMinor: 0, status: "repaid" });
    expect(after.repayments[0]).toMatchObject({ amountMinor: 100_000, totalMinor: 250_000 });
    const s = await moneySummary("2026-02-01");
    expect(s.spentMinor).toBe(150_000);
    expect(s.savedMinor).toBe(-150_000);
    expect(s.byCategory.find((c) => c.categoryId === eating)?.spentMinor).toBe(150_000);

    // Changing the amount below the part linked makes it all of it
    await updateTransaction(tx.id, { amountMinor: 80_000 }, "dashboard");
    expect((await getTransaction(tx.id)).linkAmountMinor).toBeNull();
    expect((await getDebt(loan.id)).repaidMinor).toBe(80_000);
    expect((await moneySummary("2026-02-01")).spentMinor).toBe(0);
  });

  it("unlinking leaves the money as an ordinary expense again, and history can undo the link", async () => {
    const loan = await createDebt({ lender: "Ali", amountMinor: 50_000, accountId: cash, occurredAt: at(3, 1) });
    const tx = await createTransaction({ accountId: bank, direction: "out", amountMinor: 30_000, occurredAt: at(3, 3) });
    await linkRepayment(loan.id, { transactionId: tx.id, amountMinor: 20_000 });
    expect((await moneySummary("2026-03-01")).spentMinor).toBe(10_000);

    const back = await unlinkRepayment(loan.id, tx.id);
    expect(back.repaidMinor).toBe(0);
    expect(await getTransaction(tx.id)).toMatchObject({ debtId: null, linkAmountMinor: null });
    expect((await moneySummary("2026-03-01")).spentMinor).toBe(30_000);

    const [unlink] = await listTransactionHistory(tx.id);
    await undoTransactionChange(unlink!.id, "dashboard");
    expect(await getTransaction(tx.id)).toMatchObject({ debtId: loan.id, linkAmountMinor: 20_000 });

    // Deleted and restored, it keeps the part linked
    await deleteTransaction(tx.id, "dashboard");
    expect((await getDebt(loan.id)).repaidMinor).toBe(0);
    const [del] = await listTransactionHistory(tx.id);
    await undoTransactionChange(del!.id, "dashboard");
    expect((await getDebt(loan.id)).repaidMinor).toBe(20_000);
  });

  it("refuses money in, more than the money, another currency, another loan or a forgiven loan", async () => {
    const loan = await createDebt({ lender: "Mona", amountMinor: 10_000, accountId: cash, occurredAt: at(4, 1) });
    const other = await createDebt({ lender: "Karim", amountMinor: 10_000, accountId: cash, occurredAt: at(4, 1) });
    const income = await createTransaction({ accountId: bank, direction: "in", amountMinor: 5_000, occurredAt: at(4, 2) });
    const out = await createTransaction({ accountId: bank, direction: "out", amountMinor: 5_000, occurredAt: at(4, 2) });
    const dollars = await createTransaction({ accountId: usd, direction: "out", amountMinor: 1_000, occurredAt: at(4, 2) });
    await expect(linkRepayment(loan.id, { transactionId: income.id, amountMinor: 5_000 })).rejects.toThrow(/went out/);
    await expect(linkRepayment(loan.id, { transactionId: out.id, amountMinor: 6_000 })).rejects.toThrow(/more than/);
    await expect(linkRepayment(loan.id, { transactionId: dollars.id, amountMinor: 1_000 })).rejects.toThrow(/EGP/);
    expect((await repaymentCandidates(loan.id)).map((x) => x.id)).not.toContain(dollars.id);
    await linkRepayment(other.id, { transactionId: out.id, amountMinor: 5_000 });
    await expect(linkRepayment(loan.id, { transactionId: out.id, amountMinor: 5_000 })).rejects.toThrow(/another loan/);
    await updateDebt(loan.id, { closed: "forgiven" });
    await expect(linkRepayment(loan.id, { transactionId: out.id, amountMinor: 5_000 })).rejects.toThrow(/Open it again/);
  });

  it("an expense someone owes you for is not offered and can't be linked", async () => {
    const loan = await createDebt({ lender: "Hany", amountMinor: 10_000, accountId: cash, occurredAt: at(5, 1) });
    const dinner = await createTransaction({ accountId: cash, direction: "out", amountMinor: 4_000, categoryId: eating, occurredAt: at(5, 2) });
    await setOwed(dinner.id, { owedBy: "Ali", amountMinor: 2_000 });
    expect((await repaymentCandidates(loan.id)).map((x) => x.id)).not.toContain(dinner.id);
    await expect(linkRepayment(loan.id, { transactionId: dinner.id, amountMinor: 4_000 })).rejects.toThrow(/owes you/);
  });
});

describe("Owed to me: money that came back, already recorded", () => {
  it("links an InstaPay received to the expense: paid back, never income, and the account is not raised twice", async () => {
    const dinner = await createTransaction({ accountId: cash, direction: "out", amountMinor: 60_000, categoryId: eating, merchant: "Dinner", occurredAt: at(6, 1) });
    await setOwed(dinner.id, { owedBy: "Ali", amountMinor: 30_000 });
    const received = await createTransaction({ accountId: bank, direction: "in", amountMinor: 30_000, merchant: "InstaPay Ali", occurredAt: at(6, 3) });
    const paid = await createTransaction({ accountId: bank, direction: "in", amountMinor: 900_000, categoryId: salary, occurredAt: at(6, 3) });
    const bankBefore = (await getAccount(bank)).balanceMinor;

    const offered = (await paybackCandidates(dinner.id)).map((x) => x.id);
    expect(offered).toContain(received.id);
    expect(offered).not.toContain(paid.id); // salary is income, not a pay-back

    const item = await linkOwedPayback(dinner.id, { transactionId: received.id, amountMinor: 30_000 });
    expect(item).toMatchObject({ paidBackMinor: 30_000, remainingMinor: 0, status: "paid" });
    expect(item.paybacks[0]).toMatchObject({ id: received.id, amountMinor: 30_000, totalMinor: 30_000, accountId: bank });
    expect((await getAccount(bank)).balanceMinor).toBe(bankBefore);
    expect(await getTransaction(received.id)).toMatchObject({ settlesTransactionId: dinner.id, categoryId: settling });
    expect((await moneySummary("2026-06-01")).incomeMinor).toBe(900_000);
  });

  it("links part of the money, settles the rest on request, and unlinks", async () => {
    const trip = await createTransaction({ accountId: cash, direction: "out", amountMinor: 100_000, categoryId: eating, occurredAt: at(7, 1) });
    await setOwed(trip.id, { owedBy: "Sara", amountMinor: 80_000 });
    const received = await createTransaction({ accountId: bank, direction: "in", amountMinor: 50_000, occurredAt: at(7, 2) });

    const item = await linkOwedPayback(trip.id, { transactionId: received.id, amountMinor: 20_000, settle: true });
    expect(item).toMatchObject({ paidBackMinor: 20_000, status: "settled" });
    expect(item.paybacks[0]).toMatchObject({ amountMinor: 20_000, totalMinor: 50_000 });

    // Linked again: change the part
    const more = await linkOwedPayback(trip.id, { transactionId: received.id, amountMinor: 50_000 });
    expect(more.paidBackMinor).toBe(50_000);

    const back = await unlinkOwedPayback(trip.id, received.id);
    expect(back.paidBackMinor).toBe(0);
    expect(await getTransaction(received.id)).toMatchObject({ settlesTransactionId: null, linkAmountMinor: null });
    expect((await getOwed(trip.id)).paybacks).toHaveLength(0);
  });

  it("refuses money out, more than the money, or money already all paying back another expense", async () => {
    const a = await createTransaction({ accountId: cash, direction: "out", amountMinor: 10_000, occurredAt: at(8, 1) });
    const b = await createTransaction({ accountId: cash, direction: "out", amountMinor: 10_000, occurredAt: at(8, 1) });
    await setOwed(a.id, { owedBy: "X", amountMinor: 10_000 });
    await setOwed(b.id, { owedBy: "Y", amountMinor: 10_000 });
    const received = await createTransaction({ accountId: bank, direction: "in", amountMinor: 5_000, occurredAt: at(8, 2) });
    await expect(linkOwedPayback(a.id, { transactionId: b.id, amountMinor: 1_000 })).rejects.toThrow(/came into/);
    await expect(linkOwedPayback(a.id, { transactionId: received.id, amountMinor: 6_000 })).rejects.toThrow(/more than/);
    await linkOwedPayback(a.id, { transactionId: received.id, amountMinor: 5_000 });
    await expect(linkOwedPayback(b.id, { transactionId: received.id, amountMinor: 5_000 })).rejects.toThrow(/already pays back other things/);
    expect((await paybackCandidates(b.id)).map((x) => x.id)).not.toContain(received.id);
  });
});

describe("Owed to me: one transfer that paid back several things", () => {
  it("puts parts of one transfer on several expenses, never more than the transfer, and unlinks each", async () => {
    const lunch = await createTransaction({ accountId: cash, direction: "out", amountMinor: 30_000, categoryId: eating, occurredAt: at(9, 1) });
    const taxi = await createTransaction({ accountId: cash, direction: "out", amountMinor: 70_000, categoryId: eating, occurredAt: at(9, 2) });
    const extra = await createTransaction({ accountId: cash, direction: "out", amountMinor: 50_000, categoryId: eating, occurredAt: at(9, 2) });
    await setOwed(lunch.id, { owedBy: "Omar", amountMinor: 30_000 });
    await setOwed(taxi.id, { owedBy: "Omar", amountMinor: 70_000 });
    await setOwed(extra.id, { owedBy: "Omar", amountMinor: 50_000 });
    const transfer = await createTransaction({ accountId: bank, direction: "in", amountMinor: 100_000, merchant: "InstaPay Omar", occurredAt: at(9, 5) });
    const bankBefore = (await getAccount(bank)).balanceMinor;

    expect((await linkOwedPayback(lunch.id, { transactionId: transfer.id, amountMinor: 30_000 })).status).toBe("paid");
    const offered = (await paybackCandidates(taxi.id)).find((x) => x.id === transfer.id);
    expect(offered?.linkFreeMinor).toBe(70_000);
    await expect(linkOwedPayback(taxi.id, { transactionId: transfer.id, amountMinor: 80_000 })).rejects.toThrow(/free/);
    const t2 = await linkOwedPayback(taxi.id, { transactionId: transfer.id, amountMinor: 70_000 });
    expect(t2).toMatchObject({ paidBackMinor: 70_000, status: "paid" });
    expect(t2.paybacks[0]).toMatchObject({ id: transfer.id, amountMinor: 70_000, totalMinor: 100_000 });
    expect((await getAccount(bank)).balanceMinor).toBe(bankBefore);

    // Nothing left of it: not offered for a third expense
    expect((await paybackCandidates(extra.id)).map((x) => x.id)).not.toContain(transfer.id);
    expect((await moneySummary("2026-09-01")).incomeMinor).toBe(0);

    // Change the part on the second one, then unlink each
    expect((await linkOwedPayback(taxi.id, { transactionId: transfer.id, amountMinor: 50_000 })).paidBackMinor).toBe(50_000);
    expect((await paybackCandidates(extra.id)).find((x) => x.id === transfer.id)?.linkFreeMinor).toBe(20_000);
    expect((await unlinkOwedPayback(taxi.id, transfer.id)).paidBackMinor).toBe(0);
    expect((await getOwed(lunch.id)).paidBackMinor).toBe(30_000);
    expect((await unlinkOwedPayback(lunch.id, transfer.id)).paidBackMinor).toBe(0);
  });

  it("deleting the transfer takes its parts with it, and restoring it brings them back", async () => {
    const a = await createTransaction({ accountId: cash, direction: "out", amountMinor: 10_000, occurredAt: at(10, 1) });
    const b = await createTransaction({ accountId: cash, direction: "out", amountMinor: 10_000, occurredAt: at(10, 1) });
    await setOwed(a.id, { owedBy: "Sara", amountMinor: 10_000 });
    await setOwed(b.id, { owedBy: "Sara", amountMinor: 10_000 });
    const transfer = await createTransaction({ accountId: bank, direction: "in", amountMinor: 20_000, occurredAt: at(10, 2) });
    await linkOwedPayback(a.id, { transactionId: transfer.id, amountMinor: 10_000 });
    await linkOwedPayback(b.id, { transactionId: transfer.id, amountMinor: 10_000 });

    await deleteTransaction(transfer.id, "dashboard");
    expect((await getOwed(b.id)).paidBackMinor).toBe(0);
    const [del] = await listTransactionHistory(transfer.id);
    await undoTransactionChange(del!.id, "dashboard");
    expect((await getOwed(a.id)).paidBackMinor).toBe(10_000);
    expect((await getOwed(b.id)).paidBackMinor).toBe(10_000);
  });
});
