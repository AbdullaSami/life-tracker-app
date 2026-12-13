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

import { CA_EGYPT_RULES, CIB_RULES } from "./index";

describe("CIB starter rules (real messages)", () => {
  const byName = Object.fromEntries(CIB_RULES.map((r) => [r.name, r]));
  const run = (name: string, body = byName[name]!.sample) => testRule(byName[name]!.pattern, body);

  it("reads an ATM withdrawal", () => {
    const r = run("ATM withdrawal");
    expect(r.matched).toBe(true);
    expect(r.fields).toEqual({ amountMinor: 100_000, currency: "EGP", merchant: "BM GAS STATION SADAT 2", last4: "3416", balanceMinor: 188_070 });
  });
  it("reads an Apple Pay purchase, balance glued to the time", () => {
    expect(run("Card or Apple Pay purchase").fields).toEqual({ amountMinor: 4_890, currency: "EGP", merchant: "KAZYON", last4: "3416", balanceMinor: 123_480 });
  });
  it("reads a card purchase without Apple Pay", () => {
    const body = "تم خصم EGP 120.00 من بطاقة الخصم المباشر # **3416 عند TALABAT في 05/12/26 11:02 الرصيد المتاح EGP 900.00";
    expect(run("Card or Apple Pay purchase", body).fields).toMatchObject({ amountMinor: 12_000, merchant: "TALABAT", balanceMinor: 90_000 });
  });
  it("reads an InstaPay transfer out", () => {
    expect(run("InstaPay sent").fields).toEqual({ amountMinor: 7_500, currency: "EGP", merchant: "تحويل لحظي", last4: "6492" });
  });
  it("reads an InstaPay transfer in, with the sender's name", () => {
    expect(run("InstaPay received").fields).toEqual({ amountMinor: 60_000, currency: "EGP", merchant: "SAMY ABDEL FATTAH ABDEL", last4: "6492" });
  });
  it("ignores a declined transaction", () => {
    expect(run("Declined card transaction").matched).toBe(true);
  });
  it("does not cross-match: each sample matches only its own rule", () => {
    for (const sample of CIB_RULES) {
      const hits = CIB_RULES.filter((r) => testRule(r.pattern, sample.sample).matched).map((r) => r.name);
      expect(hits).toEqual([sample.name]);
    }
  });
});

describe("CA Egypt salary rule", () => {
  const rule = CA_EGYPT_RULES[0]!;
  it("reads the salary message", () => {
    expect(testRule(rule.pattern, rule.sample).fields).toEqual({ amountMinor: 1_800_000, currency: "EGP", merchant: "تحويل مرتبات", last4: "5171" });
  });
  it("also reads the spelling with hamza and without the time", () => {
    const r = testRule(rule.pattern, "تم إضافة 18,000.00 جم الى حساب ***5171 يوم 01/11 - تحويل مرتبات");
    expect(r.fields).toMatchObject({ amountMinor: 1_800_000, last4: "5171" });
  });
  it("does not match CIB messages", () => {
    for (const c of CIB_RULES) expect(testRule(rule.pattern, c.sample).matched).toBe(false);
  });
});

describe("isInstaPay", async () => {
  const { isInstaPay } = await import("./index");
  it("spots InstaPay messages in Arabic and English", () => {
    expect(isInstaPay("تم تنفيذ تحويل لحظي بمبلغ 75.00 جم من حسابك")).toBe(true);
    expect(isInstaPay("InstaPay transfer of EGP 500 sent")).toBe(true);
    expect(isInstaPay("تم خصم EGP 48.90 من بطاقة الخصم المباشر")).toBe(false);
  });
});
