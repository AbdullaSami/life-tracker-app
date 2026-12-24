import { describe, expect, it } from "vitest";
import { adjustmentLabel, balanceEffect, changeEffect, isLikelyDuplicate, reconcileCauses, reconcileCauseText, reconcileHeadline, reconcileNoCauseText, type ReconcileTx } from "./index";

const CASH = "cash";
const BANK = "bank";
let n = 0;
const tx = (p: Partial<ReconcileTx>): ReconcileTx => ({
  id: `t${++n}`,
  accountId: CASH,
  direction: "out",
  transferAccountId: null,
  amountMinor: 10_000,
  currency: "EGP",
  occurredAt: "2026-12-12T10:00:00.000Z",
  ...p,
});

describe("balanceEffect", () => {
  it("adds money in, takes money out, and counts both sides of a transfer", () => {
    expect(balanceEffect(tx({ direction: "in", amountMinor: 500 }), CASH)).toBe(500);
    expect(balanceEffect(tx({ direction: "out", amountMinor: 500 }), CASH)).toBe(-500);
    const withdrawal = tx({ accountId: BANK, direction: "transfer", transferAccountId: CASH, amountMinor: 500 });
    expect(balanceEffect(withdrawal, CASH)).toBe(500);
    expect(balanceEffect(withdrawal, BANK)).toBe(-500);
    expect(balanceEffect(tx({ accountId: BANK }), CASH)).toBe(0);
  });

  it("measures a change: an edit from 1,000 to 1,500 in raised the balance by 500", () => {
    const before = tx({ direction: "in", amountMinor: 100_000 });
    expect(changeEffect({ before, after: { ...before, amountMinor: 150_000 } }, CASH)).toBe(50_000);
    expect(changeEffect({ before, after: null }, CASH)).toBe(-100_000);
    expect(changeEffect({ before: null, after: before }, CASH)).toBe(100_000);
  });
});

describe("reconcileCauses", () => {
  it("finds the Dec 12 case: a withdrawal recorded twice puts 1,500 too much in Cash", () => {
    const sms = tx({ accountId: BANK, direction: "transfer", transferAccountId: CASH, amountMinor: 150_000 });
    const manual = tx({ direction: "in", amountMinor: 150_000, occurredAt: "2026-12-12T10:05:00.000Z" });
    const other = tx({ direction: "out", amountMinor: 4_000 });
    const causes = reconcileCauses({
      accountId: CASH,
      currency: "EGP",
      differenceMinor: 150_000, // the app shows 2,519, you counted 1,019
      transactions: [manual, sms, other],
      duplicatePairs: [[manual, sms]],
    });
    expect(causes[0]).toMatchObject({ kind: "duplicate", transactionId: manual.id, otherTransactionId: sms.id, exact: true, closesMinor: 150_000 });
    // Not offered again on their own
    expect(causes.filter((c) => c.kind === "same_amount")).toEqual([]);
  });

  it("offers money in of exactly the gap when the app shows too much, and money out when it shows too little", () => {
    const income = tx({ direction: "in", amountMinor: 20_000 });
    const expense = tx({ direction: "out", amountMinor: 20_000 });
    const tooMuch = reconcileCauses({ accountId: CASH, currency: "EGP", differenceMinor: 20_000, transactions: [income, expense] });
    expect(tooMuch.map((c) => [c.kind, c.transactionId])).toEqual([["same_amount", income.id]]);
    const tooLittle = reconcileCauses({ accountId: CASH, currency: "EGP", differenceMinor: -20_000, transactions: [income, expense] });
    expect(tooLittle.map((c) => [c.kind, c.transactionId])).toEqual([["same_amount", expense.id]]);
  });

  it("offers half the gap recorded the wrong way: 300 in that was 300 out leaves the app 600 high", () => {
    const wrong = tx({ direction: "in", amountMinor: 30_000 });
    const causes = reconcileCauses({ accountId: CASH, currency: "EGP", differenceMinor: 60_000, transactions: [wrong] });
    expect(causes).toEqual([{ kind: "wrong_direction", transactionId: wrong.id, closesMinor: 60_000, exact: true }]);
  });

  it("puts first a recent edit that moved the balance by exactly the gap, and only while it can be undone", () => {
    const before = tx({ direction: "out", amountMinor: 5_000 });
    const after = { ...before, amountMinor: 500 }; // 50 typed as 5: Cash went up by 45
    const change = { id: "c1", transactionId: before.id, before, after, changedAt: "2026-12-20T10:00:00.000Z", canUndo: true };
    const causes = reconcileCauses({ accountId: CASH, currency: "EGP", differenceMinor: 4_500, transactions: [tx({ direction: "in", amountMinor: 4_500 })], changes: [change] });
    expect(causes[0]).toMatchObject({ kind: "recent_change", changeId: "c1", transactionId: before.id, exact: true });
    expect(causes[1]!.kind).toBe("same_amount");
    expect(reconcileCauses({ accountId: CASH, currency: "EGP", differenceMinor: 4_500, transactions: [], changes: [{ ...change, canUndo: false }] })).toEqual([]);
    // An add is offered as the transaction itself, not as a change
    expect(reconcileCauses({ accountId: CASH, currency: "EGP", differenceMinor: -500, transactions: [], changes: [{ ...change, before: null }] })).toEqual([]);
  });

  it("offers a smaller duplicate that narrows the gap, after the exact ones", () => {
    const a = tx({ direction: "in", amountMinor: 10_000 });
    const b = tx({ direction: "in", amountMinor: 10_000 });
    const exact = tx({ direction: "in", amountMinor: 25_000 });
    const causes = reconcileCauses({ accountId: CASH, currency: "EGP", differenceMinor: 25_000, transactions: [a, b, exact], duplicatePairs: [[a, b]] });
    expect(causes.map((c) => [c.kind, c.exact])).toEqual([
      ["same_amount", true],
      ["duplicate", false],
    ]);
  });

  it("skips other currencies, adjustments, and duplicates that would widen the gap", () => {
    const usd = tx({ direction: "in", amountMinor: 1_000, currency: "USD" });
    const adj = tx({ direction: "in", amountMinor: 1_000, isAdjustment: true });
    const outA = tx({ direction: "out", amountMinor: 1_000 });
    const outB = tx({ direction: "out", amountMinor: 1_000 });
    expect(reconcileCauses({ accountId: CASH, currency: "EGP", differenceMinor: 1_000, transactions: [usd, adj, outA, outB], duplicatePairs: [[outA, outB]] })).toEqual([]);
  });

  it("has nothing to say when the balance matches", () => {
    expect(reconcileCauses({ accountId: CASH, currency: "EGP", differenceMinor: 0, transactions: [tx({ direction: "in" })] })).toEqual([]);
  });
});

describe("duplicates and adjustments", () => {
  it("never flags an adjustment as a duplicate", () => {
    const a = tx({ direction: "in", amountMinor: 1_000 });
    expect(isLikelyDuplicate(a, { ...a, id: "x" })).toBe(true);
    expect(isLikelyDuplicate(a, { ...a, id: "x", isAdjustment: true })).toBe(false);
  });
});

describe("cash check wording", () => {
  it("says which way the gap points and what an adjustment does", () => {
    expect(reconcileHeadline(150_000, "EGP")).toBe("The app shows 1,500 EGP more than you have.");
    expect(reconcileHeadline(-5_000, "EGP")).toBe("The app shows 50 EGP less than you have.");
    expect(reconcileHeadline(0, "EGP")).toBe("It matches. Nothing to fix.");
    expect(adjustmentLabel(150_000, "EGP")).toBe("Take 1,500 EGP off the balance");
    expect(adjustmentLabel(-5_000, "EGP")).toBe("Add 50 EGP to the balance");
    expect(reconcileCauseText({ kind: "duplicate", exact: false, closesMinor: 10_000, transaction: { direction: "in" } }, 25_000, "EGP")).toContain("closes 100 EGP");
    expect(reconcileNoCauseText(1)).toContain("expense you didn't record");
  });
});
