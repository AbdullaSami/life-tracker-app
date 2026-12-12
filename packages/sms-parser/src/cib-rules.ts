import type { RuleAction } from "./index";

/**
 * Starting rules for CIB's Arabic messages. Patterns run on the normalised text
 * (digits as 0-9, spaces collapsed). The seed adds them for the CIB bank.
 */
export interface StarterRule {
  name: string;
  action: RuleAction;
  priority: number;
  pattern: string;
  sample: string;
}

const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const BALANCE = String.raw`الرصيد المتاح\s*[A-Z]{3}\s*(?<balance>${NUM})`;

export const CIB_RULES: StarterRule[] = [
  {
    name: "Declined card transaction",
    action: "ignore",
    priority: 10,
    pattern: String.raw`تم رفض المعاملة على بطاقتك`,
    sample: "تم رفض المعاملة على بطاقتك # **3416 من CIB CIB Aghakhan Br نظرًا لإدخال رقم سري غير صحيح. يمكنك تغير الرقم السري من خلال تطبيق https://cib.eg/01d11d CIB",
  },
  {
    name: "ATM withdrawal",
    action: "withdrawal",
    priority: 20,
    pattern: String.raw`تم سحب مبلغ\s*(?<currency>[A-Z]{3})\s*(?<amount>${NUM}) من بطاقة الخصم المباشر المنتهية بـ?\s*\*+(?<last4>\d{4}) من (?<merchant>.+?) في \d{1,2}/\d{1,2}/\d{2,4}.*?${BALANCE}`,
    sample: "تم سحب مبلغ  EGP 1000.00  من بطاقة الخصم المباشر المنتهية بـ **3416 من BM GAS STATION SADAT 2 في 03/12/26 09:45 ، الرصيد المتاح EGP 1880.70",
  },
  {
    name: "Card or Apple Pay purchase",
    action: "out",
    priority: 30,
    pattern: String.raw`تم خصم\s*(?<currency>[A-Z]{3})\s*(?<amount>${NUM}) من بطاقة الخصم المباشر\s*#?\s*\*+(?<last4>\d{4})(?: باستخدام .+?)? عند (?<merchant>.+?) في \s*\d{1,2}/\d{1,2}/\d{2,4}.*?${BALANCE}`,
    sample: "تم خصم EGP 48.90  من بطاقة الخصم المباشر # **3416 باستخدام Apple Pay عند  KAZYON في  04/12/26 20:23الرصيد المتاح  EGP1234.80.",
  },
  {
    name: "InstaPay sent",
    action: "out",
    priority: 40,
    pattern: String.raw`(?<merchant>تحويل لحظي) بمبلغ (?<amount>${NUM}) (?<currency>جم|ج\.م|EGP) من حسابك المنتهي بـ?\s*\*+(?<last4>\d{4})`,
    sample: "يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 75.00 جم من حسابك المنتهي بـ ********6492 برقم مرجعي d3ede3b4 بتاريخ 01-12-2026 17:33 للمزيد، برجاء الاتصال بـ 19666 ",
  },
  {
    name: "InstaPay received",
    action: "in",
    priority: 50,
    pattern: String.raw`تحويل لحظي بمبلغ (?<amount>${NUM}) (?<currency>جم|ج\.م|EGP) إلى حسابك المنتهي بـ?\s*\*+(?<last4>\d{4}) من (?<merchant>.+?) برقم مرجعي`,
    sample: "يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 600.00 جم إلى حسابك المنتهي بـ ********6492 من SAMY ABDEL FATTAH ABDEL برقم مرجعي 45657427 بتاريخ 02-12-2026 13:37 للمزيد، برجاء الاتصال بـ 19666",
  },
];

/** Crédit Agricole Egypt (sender "CA-Egypt"): the salary message. */
export const CA_EGYPT_RULES: StarterRule[] = [
  {
    name: "Salary transfer",
    action: "in",
    priority: 10,
    pattern: String.raw`تم [اإ]ضافة (?<amount>${NUM}) (?<currency>جم|ج\.م|EGP) (?:إلى|الى) حساب \*+(?<last4>\d{4}) يوم \d{1,2}/\d{1,2}(?: \d{1,2}:\d{2})?\s*-?\s*(?<merchant>تحويل مرتبات)`,
    sample: "تم اضافة 18000.00 جم إلى حساب ***5171 يوم 01/10 12:10  - تحويل مرتبات",
  },
];
