import { describe, expect, it } from "vitest";
import { atmFeeNote, atmFromNote, canHaveAtmFee, isCashWithdrawal, isOwnBankAtm } from "./atm-fee";

const cib = { name: "CIB", smsSenders: ["CIB"] };

describe("isOwnBankAtm", () => {
  it("knows the bank's own ATM by its name", () => {
    expect(isOwnBankAtm("CIB Aghakhan Br", cib)).toBe(true);
    expect(isOwnBankAtm("cib atm maadi", cib)).toBe(true);
  });
  it("calls another bank's ATM by name", () => {
    expect(isOwnBankAtm("BM GAS STATION SADAT 2", cib)).toBe(false);
    expect(isOwnBankAtm("NBE ATM NASR CITY", cib)).toBe(false);
  });
  it("does not match the bank's name inside another word", () => {
    expect(isOwnBankAtm("CIBUS MALL", cib)).toBe(false);
  });
  it("matches by the SMS sender name when the bank's name is long", () => {
    expect(isOwnBankAtm("NBE TAGAMOA", { name: "National Bank of Egypt", smsSenders: ["NBE"] })).toBe(true);
    expect(isOwnBankAtm("CREDIT AGRICOLE ZAMALEK", { name: "Crédit Agricole", smsSenders: ["CAEGYPT"] })).toBe(true);
    expect(isOwnBankAtm("AGRICOLE STREET", { name: "Crédit Agricole", smsSenders: ["CAEGYPT"] })).toBe(false);
  });
  it("can't tell without an ATM name", () => {
    expect(isOwnBankAtm(undefined, cib)).toBeNull();
    expect(isOwnBankAtm("  ", cib)).toBeNull();
  });
});

describe("withdrawals", () => {
  const bank = { kind: "bank" };
  const cash = { kind: "cash" };
  it("is a transfer from a non-cash account into cash", () => {
    expect(isCashWithdrawal("transfer", bank, cash)).toBe(true);
    expect(isCashWithdrawal("transfer", cash, bank)).toBe(false);
    expect(isCashWithdrawal("transfer", bank, bank)).toBe(false);
    expect(isCashWithdrawal("out", bank, cash)).toBe(false);
  });
  it("only in Egyptian pounds can carry the fee", () => {
    expect(canHaveAtmFee("transfer", "EGP", bank, cash)).toBe(true);
    expect(canHaveAtmFee("transfer", "USD", bank, cash)).toBe(false);
  });
  it("reads the ATM from the withdrawal's note", () => {
    expect(atmFromNote("Cash withdrawal, BM GAS STATION SADAT 2")).toBe("BM GAS STATION SADAT 2");
    expect(atmFromNote("Cash withdrawal")).toBeNull();
    expect(atmFeeNote("BM GAS STATION SADAT 2")).toBe("Another bank's ATM fee (BM GAS STATION SADAT 2)");
  });
});
