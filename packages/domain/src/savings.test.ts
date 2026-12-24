import { describe, expect, it } from "vitest";
import { formatMonth, formatShortMonth, parseMonth } from "./dates";
import { netSavedBetween, projectGoal, savingsDirection } from "./savings";

describe("projectGoal", () => {
  it("projects the finish month at the monthly amount", () => {
    // 18,000 of 60,000 at 2,000 a month -> 21 months after Dec 2026 -> Sep 2028
    const p = projectGoal({ targetMinor: 6_000_000, savedMinor: 1_800_000, monthlyMinor: 200_000 }, "2026-12-08");
    expect(p.progressPercent).toBe(30);
    expect(p.expectedFinishOn).toBe("2028-09-01");
    expect(p.neededMonthlyMinor).toBeNull();
  });
  it("says what monthly amount meets a target date when behind", () => {
    const p = projectGoal({ targetMinor: 4_500_000, savedMinor: 950_000, monthlyMinor: 200_000, targetDate: "2027-06-30" }, "2026-12-08");
    expect(p.expectedFinishOn).toBe("2028-06-01");
    // 35,500 over 6 months = 5,917 -> rounded up to 6,000
    expect(p.neededMonthlyMinor).toBe(600_000);
  });
  it("needs nothing extra when on track", () => {
    const p = projectGoal({ targetMinor: 1_000_000, savedMinor: 0, monthlyMinor: 500_000, targetDate: "2027-06-01" }, "2026-12-08");
    expect(p.neededMonthlyMinor).toBeNull();
  });
  it("handles reached goals and zero monthly", () => {
    expect(projectGoal({ targetMinor: 100, savedMinor: 200, monthlyMinor: 0 }, "2026-12-08").reached).toBe(true);
    expect(projectGoal({ targetMinor: 100, savedMinor: 0, monthlyMinor: 0 }, "2026-12-08").expectedFinishOn).toBeNull();
  });
});

describe("month helpers", () => {
  it("formats and parses months", () => {
    expect(formatMonth("2026-12-08")).toBe("December 2026");
    expect(formatShortMonth("2027-08-01")).toBe("Aug 2027");
    expect(parseMonth("2026-12")).toBe("2026-12-01");
    expect(parseMonth("2026-13")).toBeNull();
    expect(parseMonth(undefined)).toBeNull();
  });
});

describe("timezone inputs", async () => {
  const { toLocalInput, fromLocalInput, formatDayTime } = await import("./dates");
  it("round-trips Cairo wall-clock time", () => {
    expect(toLocalInput("2026-12-08T11:42:00.000Z", "Africa/Cairo")).toBe("2026-12-08T13:42");
    expect(fromLocalInput("2026-12-08T13:42", "Africa/Cairo")).toBe("2026-12-08T11:42:00.000Z");
    // Summer time (UTC+3)
    expect(fromLocalInput("2026-07-01T12:00", "Africa/Cairo")).toBe("2026-07-01T09:00:00.000Z");
  });
  it("formats day and time", () => {
    expect(formatDayTime("2026-12-08T11:42:00.000Z", "Africa/Cairo")).toBe("8 Dec, 13:42");
  });
});

describe("short month names", async () => {
  const { formatShortMonth, formatDayMonth, formatDayTime } = await import("./dates");
  it("uses three letters for September", () => {
    expect(formatShortMonth("2028-09-01")).toBe("Sep 2028");
    expect(formatDayMonth("2026-09-08")).toBe("8 Sep");
    expect(formatDayTime("2026-09-08T10:05:00.000Z", "Africa/Cairo")).toBe("8 Sep, 13:05");
  });
});

describe("agenda wording helpers", async () => {
  const { formatTime, trimHour, weekStart, sinceLabel, hourIn } = await import("./dates");
  it("formats times, week start and 'since' labels", () => {
    expect(formatTime("2026-12-08T13:00:00.000Z", "Africa/Cairo")).toBe("15:00");
    expect(trimHour("09:00")).toBe("9:00");
    expect(weekStart("2026-12-08")).toBe("2026-12-06");
    expect(sinceLabel("2026-12-07", "2026-12-08")).toBe("yesterday");
    expect(sinceLabel("2026-12-03", "2026-12-08")).toBe("Thursday");
    expect(sinceLabel("2026-11-20", "2026-12-08")).toBe("20 Nov");
    expect(hourIn("Africa/Cairo", new Date("2026-12-08T05:30:00Z"))).toBe(7);
  });
});

describe("savingsDirection", () => {
  const savings = { isSavings: true };
  const checking = { isSavings: false };
  it("is in for money landing in savings and out for money leaving it", () => {
    expect(savingsDirection("in", savings)).toBe("in");
    expect(savingsDirection("out", savings)).toBe("out");
    expect(savingsDirection("transfer", checking, savings)).toBe("in");
    expect(savingsDirection("transfer", savings, checking)).toBe("out");
  });
  it("is null when no savings account is crossed, or between two savings accounts", () => {
    expect(savingsDirection("in", checking)).toBeNull();
    expect(savingsDirection("out", checking)).toBeNull();
    expect(savingsDirection("transfer", checking, checking)).toBeNull();
    expect(savingsDirection("transfer", savings, savings)).toBeNull();
    expect(savingsDirection("transfer", checking, undefined)).toBeNull();
  });
});

describe("netSavedBetween", () => {
  const into = (day: string, amountMinor: number, countsAsSavings = true) => ({ day, to: "A", amountMinor, countsAsSavings });
  const outOf = (day: string, amountMinor: number, countsAsSavings = true, from = "A") => ({ day, from, amountMinor, countsAsSavings });
  const dec = ["2026-12-01", "2026-12-31"] as const;
  it("never takes the opening balance off what you saved", () => {
    // 1,700 opening balance spent in December: nothing was saved, so Saved stays 0, not −1,700
    expect(netSavedBetween({ A: 170_000 }, [outOf("2026-12-05", 170_000)], ...dec)).toBe(0);
  });
  it("counts money in, and money out only once the account's other money is used up", () => {
    const moves = [into("2026-12-02", 135_200), outOf("2026-12-10", 50_000), outOf("2026-12-12", 100_000)];
    // 300 opening: the first 300 out comes from it, the rest (1,200) off the 1,352 saved
    expect(netSavedBetween({ A: 30_000 }, moves, ...dec)).toBe(135_200 - 120_000);
  });
  it("money marked as not savings is other money: in, it adds nothing; out, it takes nothing", () => {
    const moves = [into("2026-12-02", 100_000), into("2026-12-03", 500_000, false), outOf("2026-12-04", 500_000), outOf("2026-12-05", 40_000, false)];
    expect(netSavedBetween({}, moves, ...dec)).toBe(100_000);
  });
  it("keeps each account's opening balance to that account", () => {
    // B's opening balance doesn't cover money leaving A
    expect(netSavedBetween({ B: 1_000_000 }, [into("2026-12-02", 50_000), outOf("2026-12-03", 20_000)], ...dec)).toBe(30_000);
  });
  it("a move between two savings accounts carries saved money across and changes nothing", () => {
    const moves = [into("2026-12-02", 50_000), { day: "2026-12-03", from: "A", to: "B", amountMinor: 50_000, countsAsSavings: true }, outOf("2026-12-04", 20_000, true, "B")];
    expect(netSavedBetween({}, moves, ...dec)).toBe(30_000);
  });
  it("a month can be negative when it spends what earlier months saved, and only counts its own days", () => {
    const moves = [into("2026-11-10", 300_000), outOf("2026-12-04", 100_000), outOf("2027-01-02", 50_000)];
    expect(netSavedBetween({}, moves, "2026-11-01", "2026-11-30")).toBe(300_000);
    expect(netSavedBetween({}, moves, ...dec)).toBe(-100_000);
  });
});
