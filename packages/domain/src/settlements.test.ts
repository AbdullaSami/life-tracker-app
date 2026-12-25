import { describe, expect, it } from "vitest";
import { expenseLabel, owedShortMinor, owedState, owedText, paidBackText } from "./settlements";

describe("settlements", () => {
  it("labels an expense with its title, amount and day", () => {
    expect(expenseLabel({ merchant: "Dinner with Omar", note: null, amountMinor: 120_000, currency: "EGP", occurredAt: "2026-09-03T10:00:00Z" }, "Africa/Cairo")).toBe(
      "Dinner with Omar · 1,200 EGP · 3 Sep",
    );
    expect(expenseLabel({ merchant: null, note: null, amountMinor: 500, currency: "EGP", occurredAt: "2026-09-03T23:30:00Z" }, "Africa/Cairo")).toMatch(/^Expense · .* · 4 Sep$/);
  });

  it("says how much came back", () => {
    expect(paidBackText({ amountMinor: 120_000, currency: "EGP", paidBackMinor: 0 })).toBeNull();
    expect(paidBackText({ amountMinor: 120_000, currency: "EGP", paidBackMinor: 50_000 })).toBe("Paid back 500 of 1,200");
    expect(paidBackText({ amountMinor: 120_000, currency: "EGP", paidBackMinor: 130_000 })).toBe("Paid back");
  });
});

describe("money owed to you", () => {
  it("works out what is still owed", () => {
    expect(owedState({ owedMinor: null, paidBackMinor: 42_500, closed: null })).toEqual({ status: null, remainingMinor: 0 });
    expect(owedState({ owedMinor: 63_750, paidBackMinor: 0, closed: null })).toEqual({ status: "open", remainingMinor: 63_750 });
    expect(owedState({ owedMinor: 63_750, paidBackMinor: 42_500, closed: null })).toEqual({ status: "open", remainingMinor: 21_250 });
    expect(owedState({ owedMinor: 63_750, paidBackMinor: 70_000, closed: null })).toEqual({ status: "paid", remainingMinor: 0 });
    expect(owedState({ owedMinor: 63_750, paidBackMinor: 42_500, closed: "forgiven" })).toEqual({ status: "forgiven", remainingMinor: 0 });
    expect(owedState({ owedMinor: 63_750, paidBackMinor: 0, closed: "settled" })).toEqual({ status: "settled", remainingMinor: 0 });
  });

  it("says where it stands", () => {
    const base = { currency: "EGP", owedMinor: 63_750 };
    expect(owedText({ ...base, paidBackMinor: 42_500, remainingMinor: 21_250, status: "open" })).toBe("Paid back 425 of 637.50 · 212.50 left");
    expect(owedText({ ...base, paidBackMinor: 0, remainingMinor: 63_750, status: "open" })).toBe("637.50 owed");
    expect(owedText({ ...base, paidBackMinor: 63_750, remainingMinor: 0, status: "paid" })).toBe("Paid back 637.50");
    expect(owedText({ ...base, paidBackMinor: 42_500, remainingMinor: 0, status: "forgiven" })).toBe("Forgiven · 425 of 637.50 came back");
    expect(owedText({ ...base, paidBackMinor: 0, remainingMinor: 0, status: "settled" })).toBe("Settled · 637.50");
    expect(owedText({ currency: "EGP", owedMinor: null, paidBackMinor: 20_000, remainingMinor: 0, status: null })).toBe("200 came back · how much is owed not set");
  });
});

describe("owedShortMinor", () => {
  it("is what hasn't come back yet, whatever the mark says", () => {
    expect(owedShortMinor({ owedMinor: 33_000, paidBackMinor: 0 })).toBe(33_000);
    expect(owedShortMinor({ owedMinor: 33_000, paidBackMinor: 10_000 })).toBe(23_000);
    expect(owedShortMinor({ owedMinor: 33_000, paidBackMinor: 40_000 })).toBe(0);
    expect(owedShortMinor({ owedMinor: null, paidBackMinor: 5_000 })).toBe(0);
  });
});
