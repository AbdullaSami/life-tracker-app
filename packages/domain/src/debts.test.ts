import { describe, expect, it } from "vitest";
import { debtShortMinor, debtState, debtText } from "./debts";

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
