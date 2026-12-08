import { describe, expect, it } from "vitest";
import { guessFromSms, normalizeSender, parseAmount, testRule } from "./index";

const cibPurchase = "Purchase of EGP 1,250.00 at AMAZON EG on card ending 4417 on 08/12 12:31. Available balance EGP 18,402.55";
const cibRule = String.raw`Purchase of (?<currency>[A-Z]{3}) (?<amount>[\d,.]+) at (?<merchant>.+) on card ending (?<last4>\d{4})`;

describe("testRule", () => {
  it("reads the named groups of the handoff's CIB rule", () => {
    const r = testRule(cibRule, cibPurchase);
    expect(r.matched).toBe(true);
    expect(r.fields).toEqual({ amountMinor: 125_000, currency: "EGP", merchant: "AMAZON EG", last4: "4417" });
  });
  it("reports a broken pattern instead of throwing", () => {
    const r = testRule("Purchase of (?<amount", cibPurchase);
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
  });
  it("does not match other messages", () => {
    expect(testRule(cibRule, "Your OTP is 1234").matched).toBe(false);
  });
  it("works with Arabic digits", () => {
    const r = testRule(String.raw`خصم (?<amount>[\d,.]+) جنيه`, "تم خصم ٢٥٠٫٥٠ جنيه من حسابك");
    expect(r.fields.amountMinor).toBe(25_050);
  });
});

describe("parseAmount", () => {
  it("handles separators", () => {
    expect(parseAmount("1,250.00")).toBe(125_000);
    expect(parseAmount("1.250,00")).toBe(125_000);
    expect(parseAmount("86")).toBe(8_600);
    expect(parseAmount("abc")).toBeNull();
  });
});

describe("guessFromSms", () => {
  it("guesses a purchase and skips the balance amount", () => {
    expect(guessFromSms(cibPurchase)).toMatchObject({ direction: "out", amountMinor: 125_000, currency: "EGP", last4: "4417", merchant: "AMAZON EG", balanceMinor: 1_840_255 });
  });
  it("guesses money in", () => {
    expect(guessFromSms("Your a/c **0921 was credited with USD 300.00 Ref 88213")).toMatchObject({ direction: "in", amountMinor: 30_000, currency: "USD", last4: "0921" });
  });
  it("guesses amount-then-currency messages", () => {
    expect(guessFromSms("Trx of 86.00 EGP at UBER TRIP using card **1234")).toMatchObject({ direction: "out", amountMinor: 8_600, currency: "EGP", merchant: "UBER TRIP" });
  });
  it("flags one-time passwords", () => {
    expect(guessFromSms("Your OTP is 551234. Do not share it.")).toEqual({ isOtp: true });
  });
});

describe("normalizeSender", () => {
  it("ignores case and punctuation", () => {
    expect(normalizeSender("cib-eg")).toBe("CIBEG");
  });
});
