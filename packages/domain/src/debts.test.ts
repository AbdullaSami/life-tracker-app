import { describe, expect, it } from "vitest";
import { debtShortMinor, debtState, debtText } from "./debts";
import { changeLines } from "./history";

describe("debts", () => {
  it("is open until what you paid back covers what you borrowed", () => {
    expect(debtState({ borrowedMinor: 200_000, repaidMinor: 50_000, closed: null })).toEqual({ status: "open", remainingMinor: 150_000 });
    expect(debtState({ borrowedMinor: 200_000, repaidMinor: 200_000, closed: null })).toEqual({ status: "repaid", remainingMinor: 0 });
    expect(debtState({ borrowedMinor: 200_000, repaidMinor: 250_000, closed: null })).toEqual({ status: "repaid", remainingMinor: 0 });
  });

  it("closed by hand wins, and short ignores it", () => {
    expect(debtState({ borrowedMinor: 200_000, repaidMinor: 50_000, closed: "forgiven" })).toEqual({ status: "forgiven", remainingMinor: 0 });
    expect(debtShortMinor({ borrowedMinor: 200_000, repaidMinor: 50_000 })).toBe(150_000);
  });

  it("says where it stands", () => {
    expect(debtText({ borrowedMinor: 200_000, repaidMinor: 50_000, remainingMinor: 150_000, status: "open", currency: "EGP" })).toBe("Paid back 500 of 2,000 · 1,500 left");
    expect(debtText({ borrowedMinor: 200_000, repaidMinor: 0, remainingMinor: 200_000, status: "open", currency: "EGP" })).toBe("2,000 to pay back");
    expect(debtText({ borrowedMinor: 200_000, repaidMinor: 200_000, remainingMinor: 0, status: "repaid", currency: "EGP" })).toBe("Paid back 2,000");
    expect(debtText({ borrowedMinor: 200_000, repaidMinor: 50_000, remainingMinor: 0, status: "forgiven", currency: "EGP" })).toBe("Forgiven · 500 of 2,000 paid back");
  });
});

describe("history of a loan link", () => {
  const base = {
    accountId: "a",
    categoryId: null,
    direction: "out" as const,
    amountMinor: 200_000,
    currency: "EGP",
    occurredAt: "2026-12-01T10:00:00.000Z",
    merchant: "InstaPay",
    note: null,
    transferAccountId: null,
    projectId: null,
    countsAsSavings: true,
    settlesTransactionId: null,
  };
  it("says when money is linked to a loan, and how much of it", () => {
    const lines = changeLines({ action: "update", source: "dashboard", undoOf: null, before: base, after: { ...base, debtId: "d", linkAmountMinor: 150_000 } });
    expect(lines).toContain("Linked to a loan as money paid back");
    expect(lines.some((l) => l.startsWith("Part linked") && l.includes("1,500"))).toBe(true);
    expect(changeLines({ action: "update", source: "app", undoOf: null, before: { ...base, debtId: "d" }, after: base })).toContain("Unlinked from its loan");
  });
});
