import { describe, expect, it } from "vitest";
import { computeAllowance, spendableForMonth } from "./allowance";
import { addMonths, formatLongDay, monthDays, todayIn } from "./dates";
import { formatMoney, MINUS, parseAmountToMinor, percent } from "./money";
import { contactInput, transactionInput } from "./schemas";

describe("formatMoney", () => {
  it("shows whole amounts without decimals", () => {
    expect(formatMoney(156000, "EGP")).toBe("1,560 EGP");
  });
  it("uses a real minus sign for money out and + for money in", () => {
    expect(formatMoney(15000, "EGP", { direction: "out" })).toBe(`${MINUS}150 EGP`);
    expect(formatMoney(15000, "EGP", { direction: "in" })).toBe("+150 EGP");
    expect(formatMoney(15000, "EGP", { direction: "transfer" })).toBe("150 EGP");
  });
  it("shows decimals when there is a fraction", () => {
    expect(formatMoney(1050, "USD")).toBe("10.50 USD");
  });
});

describe("parseAmountToMinor", () => {
  it("reads commas, decimals and Arabic digits", () => {
    expect(parseAmountToMinor("1,250.5")).toBe(125050);
    expect(parseAmountToMinor("٢٥٠")).toBe(25000);
    expect(parseAmountToMinor("abc")).toBeNull();
    expect(parseAmountToMinor("1.234")).toBeNull();
  });
});

describe("percent", () => {
  it("clamps and rounds", () => {
    expect(percent(1560, 4600)).toBe(34);
    expect(percent(5, 0)).toBe(0);
    expect(percent(200, 100)).toBe(100);
  });
});

describe("computeAllowance", () => {
  // Design sample (8 Dec 2026): 12,000 EGP to spend, 4,600 spent by the 7th,
  // over on 3 Dec and 6 Dec -> 308 EGP a day for 24 days.
  const spend: Record<string, number> = {
    "2026-12-01": 30000,
    "2026-12-02": 25000,
    "2026-12-03": 165000,
    "2026-12-04": 20000,
    "2026-12-05": 30000,
    "2026-12-06": 160000,
    "2026-12-07": 30000,
    "2026-12-08": 5000,
  };
  const result = computeAllowance({ today: "2026-12-08", spendableMinor: 1_200_000, dailySpend: spend });

  it("matches the design figures", () => {
    expect(result.spentBeforeTodayMinor).toBe(460_000);
    expect(result.remainingMinor).toBe(740_000);
    expect(result.daysLeft).toBe(24);
    expect(Math.floor(result.allowanceMinor / 100)).toBe(308);
    expect(result.leftTodayMinor).toBe(result.allowanceMinor - 5000);
  });
  it("marks each past day under or over the allowance it started with", () => {
    expect(result.days).toHaveLength(31);
    expect(result.overDays).toEqual(["2026-12-03", "2026-12-06"]);
    expect(result.underDays).toBe(5);
    expect(result.days[7]?.state).toBe("today");
    expect(result.days[8]?.state).toBe("future");
  });
  it("never shows a negative allowance", () => {
    const over = computeAllowance({ today: "2026-12-08", spendableMinor: 100_000, dailySpend: spend });
    expect(over.allowanceMinor).toBe(0);
    expect(over.remainingMinor).toBeLessThan(0);
  });
  it("works out the spendable amount from income, bills and savings", () => {
    expect(spendableForMonth({ expectedIncomeMinor: 2_000_000, fixedBillsMinor: 600_000, savingsMinor: 200_000 })).toBe(1_200_000);
    expect(spendableForMonth({ expectedIncomeMinor: 0, fixedBillsMinor: 0, savingsMinor: 0, spendingBudgetMinor: 900_000 })).toBe(900_000);
  });
});

describe("dates", () => {
  it("formats the screen kicker", () => {
    expect(formatLongDay("2026-12-08")).toBe("Tuesday, 8 December");
  });
  it("clamps month arithmetic to the month's last day", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  });
  it("lists the days of a month", () => {
    expect(monthDays("2026-02-10")).toHaveLength(28);
  });
  it("uses the given timezone for today", () => {
    expect(todayIn("Africa/Cairo", new Date("2026-12-07T23:30:00Z"))).toBe("2026-12-08");
  });
});

describe("schemas", () => {
  it("requires a target account for transfers", () => {
    const r = transactionInput.safeParse({ accountId: "8f1c2b9e-4d6a-4c1e-9b7a-2f3e4d5c6b7a", direction: "transfer", amountMinor: 100 });
    expect(r.success).toBe(false);
  });
  it("validates the portfolio contact form", () => {
    const r = contactInput.safeParse({ name: "Sara", email: "sara@example.com", message: "Hi", turnstileToken: "t" });
    expect(r.success).toBe(true);
  });
});

describe("patch schemas", () => {
  it("do not fill in defaults on update", async () => {
    const { accountPatch, taskPatch } = await import("./schemas");
    expect(accountPatch.parse({ name: "CIB" })).toEqual({ name: "CIB" });
    expect(taskPatch.parse({ title: "x" })).toEqual({ title: "x" });
  });
});
