import { describe, expect, it } from "vitest";
import {
  amountMatches,
  dueDatesUntil,
  merchantMatches,
  monthlyCostMinor,
  priceChangeTitle,
  shiftDue,
  subscriptionAmountLabel,
  subscriptionBadge,
  subscriptionChip,
  subscriptionMeta,
  yearlyCostMinor,
  type SubscriptionLike,
} from "./subscriptions";

const today = "2026-12-08";
const base: SubscriptionLike = {
  name: "Netflix",
  kind: "subscription",
  amountMinor: 24_000,
  currency: "EGP",
  cycle: "monthly",
  nextDueOn: "2026-12-18",
  trialEndsOn: null,
  status: "active",
  amountVaries: false,
  lastChargedMinor: null,
  lastPaidOn: null,
};
const sub = (over: Partial<SubscriptionLike>): SubscriptionLike => ({ ...base, ...over });

describe("shiftDue", () => {
  it("keeps the anchor day where the month has it", () => {
    expect(shiftDue("2027-01-31", "monthly", 1)).toBe("2027-02-28");
    expect(shiftDue("2027-02-28", "monthly", 1, 31)).toBe("2027-03-31");
    expect(shiftDue("2026-12-18", "monthly", -1)).toBe("2026-11-18");
    expect(shiftDue("2026-03-14", "yearly", 1)).toBe("2027-03-14");
  });
  it("lists due dates up to a day, the unpaid past one included", () => {
    expect(dueDatesUntil({ nextDueOn: "2026-12-01", cycle: "monthly" }, "2027-01-07")).toEqual(["2026-12-01", "2027-01-01"]);
    expect(dueDatesUntil({ nextDueOn: "2027-03-14", cycle: "yearly" }, "2027-01-07")).toEqual([]);
  });
});

describe("costs", () => {
  it("spreads yearly items over 12 months", () => {
    expect(monthlyCostMinor(85_000, "yearly")).toBe(7_083);
    expect(monthlyCostMinor(69_000, "monthly")).toBe(69_000);
    expect(yearlyCostMinor(69_000, "monthly")).toBe(828_000);
  });
});

describe("matching bank SMS", () => {
  it("matches whole words of the merchant", () => {
    expect(merchantMatches("Netflix", "NETFLIX.COM AMSTERDAM")).toBe(true);
    expect(merchantMatches("WE", "WE INTERNET")).toBe(true);
    expect(merchantMatches("WE", "SWEETS ZAMALEK")).toBe(false);
    expect(merchantMatches("", "NETFLIX")).toBe(false);
    expect(merchantMatches("Netflix", null)).toBe(false);
  });
  it("accepts amounts within 10%, any amount when it varies", () => {
    expect(amountMatches(26_000, 24_000)).toBe(true);
    expect(amountMatches(27_000, 24_000)).toBe(false);
    expect(amountMatches(91_000, 54_000, true)).toBe(true);
  });
});

describe("subscriptionBadge", () => {
  it("words each state as the handoff does", () => {
    expect(subscriptionBadge(sub({ kind: "bill", nextDueOn: "2026-12-11" }), today)).toEqual({ label: "Due in 3 days", short: "In 3 days", tone: "brass" });
    expect(subscriptionBadge(sub({ nextDueOn: "2026-12-15" }), today)).toEqual({ label: "Upcoming", short: "In 7 days", tone: "neutral" });
    expect(subscriptionBadge(sub({ lastChargedMinor: 26_000, lastPaidOn: "2026-12-01" }), today)).toEqual({ label: "Price up from 240", short: "Price up", tone: "coral" });
    expect(subscriptionBadge(sub({ trialEndsOn: "2026-12-27", nextDueOn: "2026-12-27" }), today)).toEqual({ label: "Trial ends 27 Dec", short: "Trial ends", tone: "brass" });
    expect(subscriptionBadge(sub({ cycle: "yearly", nextDueOn: "2027-03-14", lastPaidOn: "2026-03-14" }), today)).toEqual({ label: "Paid 14 Mar 2026", short: "Paid", tone: "nile" });
    expect(subscriptionBadge(sub({ nextDueOn: "2026-12-05" }), today)).toEqual({ label: "Overdue since 5 Dec", short: "Overdue", tone: "coral" });
    expect(subscriptionBadge(sub({ status: "paused" }), today).label).toBe("Paused");
  });
  it("never flags a price change on a bill that varies", () => {
    expect(subscriptionBadge(sub({ amountVaries: true, lastChargedMinor: 60_000, nextDueOn: "2026-12-30" }), today).tone).toBe("neutral");
  });
});

describe("wording", () => {
  it("writes the row details", () => {
    expect(subscriptionMeta(sub({ kind: "bill", name: "Internet, WE", nextDueOn: "2026-12-11" }), today, "CIB ••4417")).toBe("Bill · 11 Dec · CIB ••4417");
    expect(subscriptionMeta(sub({ kind: "bill", amountVaries: true, nextDueOn: "2026-12-15" }), today, "Cash")).toBe("Bill · 15 Dec · amount varies");
    expect(subscriptionMeta(sub({ cycle: "yearly", nextDueOn: "2027-03-14" }), today, "NBE ••0921")).toBe("Yearly · 14 Mar 2027 · NBE ••0921");
    expect(subscriptionMeta(sub({ amountMinor: 10_000, trialEndsOn: "2026-12-27" }), today)).toBe("Trial ends 27 Dec, then 100 EGP monthly");
  });
  it("shows the latest charge and the price change", () => {
    const netflix = sub({ lastChargedMinor: 26_000, lastPaidOn: "2026-12-01" });
    expect(subscriptionAmountLabel(netflix)).toBe("260 EGP");
    expect(subscriptionAmountLabel(sub({ amountVaries: true, amountMinor: 54_000 }))).toBe("~540 EGP");
    expect(priceChangeTitle(netflix)).toBe("Netflix charged 260 EGP on 1 Dec, usually 240");
  });
});

describe("subscriptionChip", () => {
  it("writes the logo chip like the handoff", () => {
    expect(subscriptionChip("Internet, WE")).toBe("WE");
    expect(subscriptionChip("Netflix")).toBe("N");
    expect(subscriptionChip("iCloud+ 50 GB")).toBe("iC");
  });
});
