import { describe, expect, it } from "vitest";
import { instapayFeeMinor, instapayFeeNote } from "./fees";

describe("instapayFeeMinor", () => {
  it("charges the 0.50 EGP minimum on transfers of 500 EGP or less", () => {
    expect(instapayFeeMinor(7_500)).toBe(50); // 75 EGP
    expect(instapayFeeMinor(100)).toBe(50); // 1 EGP
    expect(instapayFeeMinor(50_000)).toBe(50); // 500 EGP: exactly 0.1%
  });
  it("charges 0.1% between 500 and 20,000 EGP", () => {
    expect(instapayFeeMinor(100_000)).toBe(100); // 1,000 EGP -> 1.00
    expect(instapayFeeMinor(123_456)).toBe(123); // 1,234.56 EGP -> 1.23
    expect(instapayFeeMinor(750_000)).toBe(750); // 7,500 EGP -> 7.50
  });
  it("caps the fee at 20.00 EGP from 20,000 EGP up", () => {
    expect(instapayFeeMinor(2_000_000)).toBe(2_000); // 20,000 EGP: exactly 0.1%
    expect(instapayFeeMinor(5_000_000)).toBe(2_000); // 50,000 EGP
  });
  it("charges nothing for nothing", () => {
    expect(instapayFeeMinor(0)).toBe(0);
  });
  it("explains the fee", () => {
    expect(instapayFeeNote(7_500)).toBe("InstaPay minimum fee (0.1% of 75 EGP is under 0.50 EGP)");
    expect(instapayFeeNote(123_456)).toBe("InstaPay fee: 0.1% of 1,234.56 EGP");
    expect(instapayFeeNote(5_000_000)).toBe("InstaPay maximum fee (0.1% of 50,000 EGP is over 20.00 EGP)");
  });
});
