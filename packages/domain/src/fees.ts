/**
 * InstaPay transfer fee (Egypt), charged on money you send:
 *   0.1% of the amount, at least 0.50 EGP (transfers of 500 EGP or less),
 *   at most 20.00 EGP (transfers of 20,000 EGP or more).
 * Money received by InstaPay has no fee.
 */
export const INSTAPAY_FEE_RATE = 0.001;
export const INSTAPAY_FEE_MIN_MINOR = 50; // 0.50 EGP
export const INSTAPAY_FEE_MAX_MINOR = 2_000; // 20.00 EGP

/** Fee in piastres for sending `amountMinor` piastres by InstaPay (rounded to the nearest piastre). */
export function instapayFeeMinor(amountMinor: number): number {
  if (amountMinor <= 0) return 0;
  const fee = Math.round(amountMinor * INSTAPAY_FEE_RATE);
  return Math.min(INSTAPAY_FEE_MAX_MINOR, Math.max(INSTAPAY_FEE_MIN_MINOR, fee));
}

/** Why the fee is what it is, for the fee transaction's note: "0.1% of 1,234.56 EGP" / "Minimum fee (0.1% of 75 EGP is under 0.50)" */
export function instapayFeeNote(amountMinor: number): string {
  const raw = Math.round(amountMinor * INSTAPAY_FEE_RATE);
  const amount = (amountMinor / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (raw < INSTAPAY_FEE_MIN_MINOR) return `InstaPay minimum fee (0.1% of ${amount} EGP is under 0.50 EGP)`;
  if (raw > INSTAPAY_FEE_MAX_MINOR) return `InstaPay maximum fee (0.1% of ${amount} EGP is over 20.00 EGP)`;
  return `InstaPay fee: 0.1% of ${amount} EGP`;
}

/**
 * "Got cash for it": you sent someone money by InstaPay and they gave you the same amount in cash.
 * The money moved from the bank account to your cash account (a transfer), the InstaPay fee stays on
 * the bank account, and there is no ATM fee.
 */
export const INSTAPAY_CASH_NOTE = "Cash via InstaPay";

/** The transfer's note: "Cash via InstaPay", with who gave you the cash when the message names them. */
export function instapayCashNote(name?: string | null): string {
  const who = name?.trim();
  return who ? `${INSTAPAY_CASH_NOTE}, ${who}` : INSTAPAY_CASH_NOTE;
}

/** Offer "Got cash for it" for an InstaPay transfer you sent from an account that is not cash, when you have a cash account. */
export function canGetCashForInstapay(instapay: boolean | undefined, direction: string, from?: { kind: string } | null, hasCash = true): boolean {
  return !!instapay && direction === "out" && !!from && from.kind !== "cash" && hasCash;
}
