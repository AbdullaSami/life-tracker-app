import { describe, expect, it } from "vitest";
import { expenseLabel, paidBackText } from "./settlements";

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
