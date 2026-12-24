import { beforeAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createAccount, createCategory, createTransaction, getAccount } from "@/lib/money";
import { buildStatement, statementFileName, totalsByCurrency, type StatementAccount, type StatementTransaction } from "./build";
import { isRtl, visualPieces } from "./bidi";
import { accountStatement } from "./data";
import { statementPdf } from "./pdf";
import { readStatementLink, signStatementLink } from "./token";
import { sheetName, statementXlsx } from "./xlsx";

const TZ = "Africa/Cairo";
/** Cairo is UTC+2 in December */
const cairo = (day: number, hh = 12, mm = 0) => new Date(Date.UTC(2026, 11, day, hh - 2, mm));

const acct = (id: string, name: string, opening = 0, extra: Partial<StatementAccount> = {}): StatementAccount => ({
  id,
  name,
  kind: "bank",
  currency: "EGP",
  bank: null,
  last4: null,
  openingBalanceMinor: opening,
  archived: false,
  ...extra,
});
let n = 0;
const tx = (accountId: string, direction: StatementTransaction["direction"], amountMinor: number, occurredAt: Date, extra: Partial<StatementTransaction> = {}): StatementTransaction => ({
  id: `t${String(++n).padStart(3, "0")}`,
  accountId,
  transferAccountId: null,
  direction,
  amountMinor,
  occurredAt,
  merchant: null,
  note: null,
  category: null,
  ...extra,
});

describe("statement math", () => {
  const accounts = [acct("cib", "CIB", 100_000), acct("sav", "Savings", 50_000), acct("cash", "Cash")];
  const transactions = [
    tx("cib", "in", 20_000, new Date(Date.UTC(2026, 10, 25, 9)), { merchant: "Before the range" }),
    tx("cib", "out", 5_000, cairo(1, 9), { merchant: "Carrefour", category: "Food" }),
    tx("cib", "transfer", 30_000, cairo(2, 10), { transferAccountId: "sav" }),
    tx("cib", "in", 400_000, cairo(3, 9), { merchant: "Salary", category: "Salary", note: "December" }),
    tx("cash", "out", 2_500, cairo(10, 23, 30), { merchant: "تشطيب الشقة", category: "تشطيب الشقة" }),
    tx("sav", "transfer", 10_000, cairo(11, 0, 30), { transferAccountId: "cash" }), // after the range (Cairo time)
  ];
  const all = buildStatement({ accounts, transactions, from: "2026-12-01", to: "2026-12-10", timezone: TZ });

  it("starts each account from its opening balance plus everything before the first day", () => {
    const cib = all.sections.find((s) => s.account.id === "cib")!;
    expect(cib.openingMinor).toBe(120_000);
    expect(cib.lines.map((l) => l.balanceMinor)).toEqual([115_000, 85_000, 485_000]);
    expect(cib.inMinor).toBe(400_000);
    expect(cib.outMinor).toBe(35_000);
    expect(cib.closingMinor).toBe(cib.openingMinor + cib.inMinor - cib.outMinor);
  });

  it("shows a transfer as money out on one account and money in on the other", () => {
    const cib = all.sections.find((s) => s.account.id === "cib")!;
    const sav = all.sections.find((s) => s.account.id === "sav")!;
    expect(cib.lines[1]).toMatchObject({ description: "Transfer to Savings", category: "Transfer", outMinor: 30_000, inMinor: 0 });
    expect(sav.lines).toHaveLength(1);
    expect(sav.lines[0]).toMatchObject({ description: "Transfer from CIB", inMinor: 30_000, outMinor: 0, balanceMinor: 80_000 });
  });

  it("cuts days in your timezone: 23:30 on the last day is in, 00:30 the next day is out", () => {
    const cash = all.sections.find((s) => s.account.id === "cash")!;
    expect(cash.lines).toHaveLength(1);
    expect(cash.lines[0]).toMatchObject({ date: "2026-12-10", time: "23:30", outMinor: 2_500 });
    expect(cash.closingMinor).toBe(-2_500);
    const sav = all.sections.find((s) => s.account.id === "sav")!;
    expect(sav.closingMinor).toBe(80_000); // the 11 Dec transfer is left out
  });

  it("one account gives the same section as in the full statement, and names the other side of a transfer", () => {
    const one = buildStatement({ accounts, transactions, from: "2026-12-01", to: "2026-12-10", timezone: TZ, accountId: "sav" });
    expect(one.single).toBe(true);
    expect(one.sections).toHaveLength(1);
    expect(one.sections[0]).toEqual(all.sections.find((s) => s.account.id === "sav"));
  });

  it("keeps the note when it is not the description, and totals per currency", () => {
    const cib = all.sections.find((s) => s.account.id === "cib")!;
    expect(cib.lines[2]).toMatchObject({ description: "Salary", note: "December" });
    expect(totalsByCurrency(all.sections)).toEqual([{ currency: "EGP", openingMinor: 170_000, inMinor: 430_000, outMinor: 37_500, closingMinor: 562_500 }]);
  });

  it("leaves out archived accounts that did nothing and hold nothing, unless asked for by name", () => {
    const old = acct("old", "Old card", 0, { archived: true });
    expect(buildStatement({ accounts: [...accounts, old], transactions, from: "2026-12-01", to: "2026-12-10", timezone: TZ }).sections).toHaveLength(3);
    expect(buildStatement({ accounts: [...accounts, old], transactions, from: "2026-12-01", to: "2026-12-10", timezone: TZ, accountId: "old" }).sections[0]).toMatchObject({ openingMinor: 0, lines: [] });
  });

  it("names the file in ASCII", () => {
    expect(statementFileName(all, "pdf")).toBe("statement-all-accounts-2026-12-01-to-2026-12-10.pdf");
    const one = buildStatement({ accounts: [acct("x", "حساب التوفير")], transactions: [], from: "2026-12-01", to: "2026-12-31", timezone: TZ, accountId: "x" });
    expect(statementFileName(one, "xlsx")).toBe("statement-account-2026-12-01-to-2026-12-31.xlsx");
  });
});

describe("Arabic in the PDF", () => {
  it("orders Arabic words right to left and keeps English and numbers left to right", () => {
    expect(isRtl("تشطيب الشقة")).toBe(true);
    expect(isRtl("Transfer to حساب")).toBe(false);
    const words = (s: string) => visualPieces(s).filter((p) => p.text !== " ").map((p) => p.text);
    expect(words("تشطيب الشقة")).toEqual(["الشقة", "تشطيب"]);
    expect(words("Transfer to حساب التوفير")).toEqual(["Transfer", "to", "التوفير", "حساب"]);
    expect(words("دفعة 2026 شقة")).toEqual(["شقة", "2026", "دفعة"]);
    expect(visualPieces("Carrefour Maadi")).toEqual([{ text: "Carrefour Maadi", rtl: false }]);
  });
});

describe("statement links", () => {
  const now = new Date("2026-12-24T10:00:00Z");
  it("round-trips, and refuses a changed or expired link", () => {
    const { token, expiresAt } = signStatementLink({ from: "2026-12-01", to: "2026-12-24", format: "xlsx" }, now);
    expect(expiresAt.toISOString()).toBe("2026-12-24T10:10:00.000Z");
    expect(readStatementLink(token, now)).toEqual({ from: "2026-12-01", to: "2026-12-24", format: "xlsx" });
    const [payload, sig] = token.split(".");
    const other = Buffer.from(Buffer.from(payload!, "base64url").toString().replace("2026-12-01", "2020-01-01")).toString("base64url");
    expect(readStatementLink(`${other}.${sig}`, now)).toBeNull();
    expect(readStatementLink(token, new Date("2026-12-24T10:11:00Z"))).toBeNull();
    expect(readStatementLink("nonsense", now)).toBeNull();
  });
});

describe("statement from the database, as PDF and Excel", () => {
  let cib: string, savings: string, finishing: string;
  beforeAll(async () => {
    const db = await freshDb();
    await db.insert(schema.settings).values({ id: 1 });
    cib = (await createAccount({ name: "CIB current", kind: "bank", last4: "4417", openingBalanceMinor: 500_000 })).id;
    savings = (await createAccount({ name: "حساب التوفير", kind: "bank", isSavings: true })).id;
    finishing = (await createCategory({ name: "تشطيب الشقة" })).id;
    await createTransaction({ accountId: cib, direction: "out", amountMinor: 120_000, categoryId: finishing, merchant: "سيراميك الجوهرة", occurredAt: cairo(4).toISOString() });
    await createTransaction({ accountId: cib, direction: "transfer", amountMinor: 100_000, transferAccountId: savings, occurredAt: cairo(5).toISOString() });
    await createTransaction({ accountId: cib, direction: "in", amountMinor: 1_400_000, merchant: "Salary", occurredAt: cairo(7).toISOString() });
  });

  it("ends each account on the balance the accounts list shows", async () => {
    const st = await accountStatement({ from: "2026-12-01", to: "2026-12-31", format: "pdf" });
    const c = st.sections.find((s) => s.account.id === cib)!;
    expect(c.openingMinor).toBe(500_000);
    expect(c.closingMinor).toBe((await getAccount(cib)).balanceMinor);
    expect(c.lines[0]).toMatchObject({ category: "تشطيب الشقة", description: "سيراميك الجوهرة", outMinor: 120_000 });
    const one = await accountStatement({ accountId: savings, from: "2026-12-01", to: "2026-12-31", format: "pdf" });
    expect(one.sections).toHaveLength(1);
    expect(one.sections[0]!.lines[0]).toMatchObject({ description: "Transfer from CIB current", inMinor: 100_000 });
    expect(one.sections[0]!.closingMinor).toBe((await getAccount(savings)).balanceMinor);
  });

  it("writes a workbook with an overview sheet and one sheet per account", async () => {
    const st = await accountStatement({ from: "2026-12-01", to: "2026-12-31", format: "xlsx" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await statementXlsx(st)) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["All accounts", "CIB current", "حساب التوفير"]);
    const sheet = wb.getWorksheet("CIB current")!;
    const values = sheet.getSheetValues().filter(Boolean) as unknown[][];
    const closing = values.find((r) => r.includes("Closing balance"))!;
    expect(closing.at(-1)).toBe(16_800); // 5,000 − 1,200 − 1,000 + 14,000
  });

  it("writes a PDF", async () => {
    const st = await accountStatement({ from: "2026-12-01", to: "2026-12-31", format: "pdf" });
    const pdf = await statementPdf(st);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5_000);
  });

  it("keeps sheet names valid and unique", () => {
    const taken = new Set<string>();
    expect(sheetName("CIB: main/joint [old]", taken)).toBe("CIB  main joint  old".replace(/\s+/g, " ").trim());
    expect(sheetName("Cash", taken)).toBe("Cash");
    expect(sheetName("cash", taken)).toBe("cash 2");
    expect(sheetName("x".repeat(40), taken)).toHaveLength(31);
  });
});
