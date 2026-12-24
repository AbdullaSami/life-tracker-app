import { describe, expect, it } from "vitest";
import { findDuplicatePairs, isLikelyDuplicate, moneyLegs, pairKey } from "./duplicates";
import { changeLines, changeTitle, snapshotLine } from "./history";

const savings = "11111111-1111-4111-8111-111111111111";
const cash = "22222222-2222-4222-8222-222222222222";
const cib = "33333333-3333-4333-8333-333333333333";

// 12 Dec: the bank message turned the ATM withdrawal into a transfer Savings -> Cash, and an income
// "Atm withdrawal" was also entered by hand into Cash 41 minutes later.
const smsTransfer = { id: "a", accountId: savings, direction: "transfer" as const, transferAccountId: cash, amountMinor: 150_000, currency: "EGP", occurredAt: "2026-12-12T08:54:00Z", smsMessageId: "m1" };
const manualIncome = { id: "b", accountId: cash, direction: "in" as const, amountMinor: 150_000, currency: "EGP", occurredAt: "2026-12-12T09:35:00Z" };

describe("likely duplicates", () => {
  it("money legs: in, out, and both sides of a transfer", () => {
    expect(moneyLegs({ accountId: cash, direction: "in" })).toEqual([`${cash}:+`]);
    expect(moneyLegs({ accountId: cash, direction: "out" })).toEqual([`${cash}:-`]);
    expect(moneyLegs({ accountId: savings, direction: "transfer", transferAccountId: cash })).toEqual([`${savings}:-`, `${cash}:+`]);
  });

  it("catches the ATM case: a transfer into Cash and an income into Cash, same amount, same day", () => {
    expect(isLikelyDuplicate(manualIncome, smsTransfer)).toBe(true);
    expect(isLikelyDuplicate(smsTransfer, manualIncome)).toBe(true);
  });

  it("matches an expense and a transfer out of the same account", () => {
    expect(isLikelyDuplicate({ ...smsTransfer, id: "x" }, { id: "y", accountId: savings, direction: "out", amountMinor: 150_000, currency: "EGP", occurredAt: "2026-12-12T20:00:00Z" })).toBe(true);
  });

  it("needs the same amount, currency, account and way, within 24 hours", () => {
    expect(isLikelyDuplicate(manualIncome, { ...smsTransfer, amountMinor: 150_001 })).toBe(false);
    expect(isLikelyDuplicate(manualIncome, { ...smsTransfer, currency: "USD" })).toBe(false);
    expect(isLikelyDuplicate(manualIncome, { ...smsTransfer, transferAccountId: cib })).toBe(false); // into another account
    expect(isLikelyDuplicate(manualIncome, { ...manualIncome, id: "c", direction: "out" })).toBe(false); // money out, not in
  });

  it("stops at 24 hours either way", () => {
    expect(isLikelyDuplicate(manualIncome, { ...smsTransfer, occurredAt: "2026-12-13T09:35:00Z" })).toBe(true); // exactly 24h
    expect(isLikelyDuplicate(manualIncome, { ...smsTransfer, occurredAt: "2026-12-13T09:36:00Z" })).toBe(false);
    expect(isLikelyDuplicate(manualIncome, { ...smsTransfer, occurredAt: "2026-12-11T09:34:00Z" })).toBe(false);
  });

  it("never matches itself or the expense an income settles", () => {
    expect(isLikelyDuplicate(manualIncome, manualIncome)).toBe(false);
    const dinner = { id: "d", accountId: cib, direction: "out" as const, amountMinor: 5_000, currency: "EGP", occurredAt: "2026-12-12T10:00:00Z" };
    const payback = { id: "e", accountId: cib, direction: "out" as const, amountMinor: 5_000, currency: "EGP", occurredAt: "2026-12-12T11:00:00Z", settlesTransactionId: "d" };
    expect(isLikelyDuplicate(dinner, payback)).toBe(false);
  });

  it("lists pairs among saved transactions, without two separate bank messages or dismissed pairs", () => {
    const twoTexts = [
      { id: "s1", accountId: cib, direction: "out" as const, amountMinor: 4_000, currency: "EGP", occurredAt: "2026-12-10T10:00:00Z", smsMessageId: "m1" },
      { id: "s2", accountId: cib, direction: "out" as const, amountMinor: 4_000, currency: "EGP", occurredAt: "2026-12-10T12:00:00Z", smsMessageId: "m2" },
    ];
    const pairs = findDuplicatePairs([manualIncome, smsTransfer, ...twoTexts]);
    expect(pairs.map(([a, b]) => [a.id, b.id])).toEqual([["b", "a"]]);
    expect(findDuplicatePairs([manualIncome, smsTransfer], new Set([pairKey("a", "b")]))).toEqual([]);
  });
});

describe("history in words", () => {
  const names: Record<string, string> = { [cash]: "Cash", [savings]: "Savings", [cib]: "CIB" };
  const l = { account: (id: string) => names[id], timezone: "Africa/Cairo" };
  const base = { accountId: cash, categoryId: null, direction: "in" as const, amountMinor: 150_000, currency: "EGP", occurredAt: "2026-12-12T09:35:00Z", merchant: "Atm withdrawal", note: null, transferAccountId: null, projectId: null, countsAsSavings: true, settlesTransactionId: null };

  it("titles a change by what it did and where", () => {
    expect(changeTitle({ action: "update", source: "dashboard", undoOf: null })).toBe("Edited on the dashboard");
    expect(changeTitle({ action: "restore", source: "app", undoOf: "x" })).toBe("Undo: restored in the app");
    expect(changeTitle({ action: "delete", source: "connector", undoOf: null })).toBe("Deleted by Claude");
  });

  it("describes a whole transaction for an add or a delete", () => {
    expect(snapshotLine(base, l)).toBe("Income 1,500 EGP into Cash (Atm withdrawal), 12 Dec 11:35");
    expect(changeLines({ action: "delete", source: "connector", before: base, after: null, undoOf: null }, l)).toEqual(["Income 1,500 EGP into Cash (Atm withdrawal), 12 Dec 11:35"]);
  });

  it("lists only the fields an edit changed", () => {
    const after = { ...base, direction: "transfer" as const, accountId: savings, transferAccountId: cash, merchant: null, note: "Cash withdrawal" };
    expect(changeLines({ action: "update", source: "dashboard", before: base, after, undoOf: null }, l)).toEqual([
      "Type: Income → Transfer",
      "From: Cash → Savings",
      "To: none → Cash",
      "Merchant: Atm withdrawal → none",
      "Note: none → Cash withdrawal",
    ]);
  });
});
