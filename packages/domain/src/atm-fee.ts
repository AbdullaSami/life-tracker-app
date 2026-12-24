/**
 * Cash withdrawn at another bank's ATM: your bank charges a flat 5.00 EGP, recorded as its own
 * "Bank fees" expense on the same bank account, linked to the withdrawal.
 *
 * A bank message names the ATM ("CIB Aghakhan Br", "BM GAS STATION SADAT 2"): when the name carries
 * your bank's name (or its SMS sender name), it is your bank's ATM and there is no fee.
 */
export const OTHER_BANK_ATM_FEE_MINOR = 500; // 5.00 EGP
export const ATM_FEE_CURRENCY = "EGP";
/** Merchant name on fee transactions. */
export const ATM_FEE_MERCHANT = "ATM fee";

interface AccountKind {
  kind: string;
}

/** Money moving from a bank (or wallet) account into a cash account: a cash withdrawal. */
export function isCashWithdrawal(direction: string, from?: AccountKind | null, to?: AccountKind | null): boolean {
  return direction === "transfer" && !!from && !!to && from.kind !== "cash" && to.kind === "cash";
}

/** A withdrawal can carry the fee: a cash withdrawal in Egyptian pounds. */
export function canHaveAtmFee(direction: string, currency: string, from?: AccountKind | null, to?: AccountKind | null): boolean {
  return currency === ATM_FEE_CURRENCY && isCashWithdrawal(direction, from, to);
}

// Words that say nothing about which bank it is.
const GENERIC = new Set(["BANK", "BANQUE", "THE", "OF", "AL", "EL", "EGYPT", "EG", "ATM", "SAE", "S", "A", "E", "CO", "BR", "BRANCH"]);

const words = (s: string) =>
  s
    .toUpperCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^A-Z0-9\u0600-\u06FF]+/)
    .filter(Boolean);

/**
 * True when the ATM in a bank message belongs to that bank, false when it belongs to another bank,
 * null when the message names no ATM (then nothing is charged).
 */
export function isOwnBankAtm(atmName: string | null | undefined, bank: { name: string; smsSenders?: string[] }): boolean | null {
  const atm = words(atmName ?? "");
  if (!atm.length) return null;
  const atmWords = new Set(atm);
  const nameWords = words(bank.name).filter((w) => !GENERIC.has(w));
  // "CIB" in "CIB Aghakhan Br"; a two-word name like "Credit Agricole" must appear whole
  if (nameWords.length === 1 && atmWords.has(nameWords[0]!)) return true;
  if (nameWords.length > 1 && atm.join(" ").includes(nameWords.join(" "))) return true;
  // Sender names ("CIB", "NBE"), at least 2 letters, as a word of the ATM name
  for (const s of bank.smsSenders ?? []) {
    const key = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (key.length >= 2 && !GENERIC.has(key) && atmWords.has(key)) return true;
  }
  return false;
}

/** Note on the fee transaction. */
export function atmFeeNote(atmName?: string | null): string {
  return atmName ? `Another bank's ATM fee (${atmName})` : "Another bank's ATM fee";
}

/** The ATM named in a withdrawal's note ("Cash withdrawal, BM GAS STATION" -> "BM GAS STATION"). */
export function atmFromNote(note: string | null | undefined): string | null {
  const m = /^Cash withdrawal,\s*(.+)$/i.exec(note?.trim() ?? "");
  return m ? m[1]!.trim() : null;
}
