/**
 * Bank SMS parsing, shared by the server (ingest) and the browser (rule tester).
 * No dependencies, no I/O.
 *
 * A rule is a JavaScript regular expression with named groups:
 *   amount, currency, merchant, last4, balance
 * e.g.  Purchase of (?<currency>[A-Z]{3}) (?<amount>[\d,.]+) at (?<merchant>.+) on card ending (?<last4>\d{4})
 */

export type RuleAction = "out" | "in" | "transfer" | "withdrawal" | "ignore";

export const GROUP_NAMES = ["amount", "currency", "merchant", "last4", "balance"] as const;

export interface ParsedFields {
  amountMinor?: number;
  currency?: string;
  merchant?: string;
  last4?: string;
  balanceMinor?: number;
}

export interface RuleTest {
  ok: boolean;
  /** Pattern does not compile */
  error?: string;
  matched: boolean;
  /** Raw named groups */
  groups: Record<string, string>;
  fields: ParsedFields;
}

const MAX_BODY = 2000;

/** Normalise SMS text: Arabic-Indic digits to 0-9, collapse whitespace. */
export function normalizeBody(body: string): string {
  return body
    .slice(0, MAX_BODY)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",")
    .replace(/\s+/g, " ")
    .trim();
}

/** Sender as stored on banks: upper case, letters/digits only ("CIB-EG" -> "CIBEG"). */
export function normalizeSender(sender: string): string {
  return sender.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** "1,250.00" / "1.250,00" / "1250" -> minor units (125000). Null when unreadable. */
export function parseAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  let s = normalizeBody(raw).replace(/[^\d.,]/g, "");
  if (!s) return null;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastComma > lastDot && s.length - lastComma - 1 === 2) {
    // European style 1.250,00
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const value = Math.round(Number(s) * 100);
  return Number.isFinite(value) && value > 0 ? value : null;
}

const CURRENCY_ALIASES: Record<string, string> = {
  EGP: "EGP", LE: "EGP", "L.E": "EGP", "L.E.": "EGP", EG: "EGP", "ج.م": "EGP", جنيه: "EGP",
  "جم": "EGP", "ج.م.": "EGP",
  USD: "USD", "$": "USD", US$: "USD",
  EUR: "EUR", "€": "EUR",
  SAR: "SAR", SR: "SAR",
  AED: "AED",
  GBP: "GBP", "£": "GBP",
};

export function normalizeCurrency(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const key = raw.trim().toUpperCase();
  return CURRENCY_ALIASES[key] ?? CURRENCY_ALIASES[raw.trim()] ?? (/^[A-Z]{3}$/.test(key) ? key : undefined);
}

function cleanMerchant(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const m = raw
    .replace(/\s+(on|at|في)\s+\d{1,2}[/-]\d{1,2}.*$/i, "") // trailing date
    .replace(/[.,;:]+$/, "")
    .trim();
  return m ? m.slice(0, 120) : undefined;
}

export function fieldsFromGroups(groups: Record<string, string | undefined>): ParsedFields {
  const fields: ParsedFields = {};
  const amount = parseAmount(groups.amount);
  if (amount) fields.amountMinor = amount;
  const currency = normalizeCurrency(groups.currency);
  if (currency) fields.currency = currency;
  const merchant = cleanMerchant(groups.merchant);
  if (merchant) fields.merchant = merchant;
  const last4 = groups.last4?.replace(/\D/g, "").slice(-4);
  if (last4 && last4.length === 4) fields.last4 = last4;
  const balance = parseAmount(groups.balance);
  if (balance) fields.balanceMinor = balance;
  return fields;
}

/** Compile a rule pattern. Case-insensitive; unicode so Arabic text works. */
export function compileRule(pattern: string): RegExp {
  return new RegExp(pattern, "iu");
}

/** Run a rule pattern against an SMS. Never throws. */
export function testRule(pattern: string, body: string): RuleTest {
  let re: RegExp;
  try {
    re = compileRule(pattern);
  } catch (e) {
    return { ok: false, error: (e as Error).message.replace(/^Invalid regular expression: /, ""), matched: false, groups: {}, fields: {} };
  }
  const m = re.exec(normalizeBody(body));
  if (!m) return { ok: true, matched: false, groups: {}, fields: {} };
  const groups = Object.fromEntries(Object.entries(m.groups ?? {}).filter(([, v]) => v !== undefined)) as Record<string, string>;
  return { ok: true, matched: true, groups, fields: fieldsFromGroups(groups) };
}

export interface Guess extends ParsedFields {
  direction?: "out" | "in";
  /** Looks like an OTP / login code: never a transaction */
  isOtp?: boolean;
}

const OUT_WORDS = /\b(purchase|purchased|paid|payment|debited|debit|withdrawal|withdrawn|spent|charged|pos|trx|transaction of)\b|خصم|شراء|سحب|مدين/i;
const IN_WORDS = /\b(credited|credit(?!\s*card)|received|deposit|deposited|refund|transfer(?:red)? to your)\b|إيداع|ايداع|تحويل وارد|دائن/i;
const OTP_WORDS = /\b(otp|one[- ]time (pass(word|code)?|code)|verification code|do not share)\b|كلمة المرور لمرة واحدة|رمز التحقق/i;
const CURRENCY_RE = "(EGP|USD|EUR|SAR|AED|GBP|L\\.?E\\.?|LE|US\\$|\\$|€|£|ج\\.?م|جنيه)";
const NUM_RE = "(\\d{1,3}(?:[,\\s]\\d{3})*(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)";

/**
 * Best guess for a message no rule could read: amount, currency, card digits, merchant, in/out.
 * Shown pre-filled in the review inbox; nothing is saved until you confirm.
 */
export function guessFromSms(body: string): Guess {
  const text = normalizeBody(body);
  if (OTP_WORDS.test(text)) return { isOtp: true };
  const g: Guess = {};

  // Amount next to a currency, either order; skip the "available balance" amount.
  const withoutBalance = text.replace(/(available |avail\.? |current )?(balance|bal\.?|الرصيد)[^.]*?(\d[\d,.]*)/gi, " ");
  const before = new RegExp(`${CURRENCY_RE}\\s?${NUM_RE}`, "iu").exec(withoutBalance);
  const after = new RegExp(`${NUM_RE}\\s?${CURRENCY_RE}`, "iu").exec(withoutBalance);
  const first = before && after ? (before.index <= after.index ? before : after) : (before ?? after);
  if (first) {
    const isBefore = first === before;
    g.amountMinor = parseAmount(isBefore ? first[2] : first[1]) ?? undefined;
    g.currency = normalizeCurrency(isBefore ? first[1] : first[2]);
  }

  const balance = new RegExp(`(?:balance|bal\\.?|الرصيد)[^\\d]{0,20}?${CURRENCY_RE}?\\s?${NUM_RE}`, "iu").exec(text);
  if (balance) g.balanceMinor = parseAmount(balance[2]) ?? undefined;

  const last4 = /(?:card|a\/c|acc(?:oun)?t|ending(?: in)?|\*{2,}|x{2,}|•{2,}|بطاقة|حساب)[^\d]{0,12}(\d{4})\b/i.exec(text);
  if (last4) g.last4 = last4[1];

  const merchant = /\b(?:at|@|from|to|لدى|في)\s+([A-Za-z0-9][\w&'.\- ]{1,60}?)(?=\s+(?:on|with|using|card|ref|by|via|for)\b|[.,;]|$)/i.exec(text);
  if (merchant) g.merchant = cleanMerchant(merchant[1]);

  const out = OUT_WORDS.test(text);
  const inn = IN_WORDS.test(text);
  if (out !== inn) g.direction = out ? "out" : "in";
  return g;
}

/** Duplicate check key: same sender and text received in the same minute. */
export function dedupeKey(sender: string, body: string, receivedAt: Date): string {
  return `${normalizeSender(sender)}|${normalizeBody(body)}|${receivedAt.toISOString().slice(0, 16)}`;
}

export { CA_EGYPT_RULES, CIB_RULES, type StarterRule } from "./cib-rules";

/** An InstaPay transfer message ("تحويل لحظي" in CIB's Arabic messages, or "InstaPay"). */
export function isInstaPay(body: string): boolean {
  return /تحويل لحظي|insta\s?pay|ا?نستا\s?باي|إنستا\s?باي/i.test(normalizeBody(body));
}
