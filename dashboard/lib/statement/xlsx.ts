import "server-only";
import ExcelJS from "exceljs";
import { toMajor } from "@life/domain";
import { totalsByCurrency, type Statement, type StatementSection } from "./build";

const MONEY = "#,##0.00;[Red]-#,##0.00";
const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F5F5B" } };
const TOTAL_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F3EC" } };

/** Excel sheet names: at most 31 characters, none of : \ / ? * [ ], and unique in the workbook. */
export function sheetName(name: string, taken: Set<string>): string {
  const base = name.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Account";
  let candidate = base;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

const major = (minor: number, currency: string) => toMajor(minor, currency);
/** A real date cell (sorts and filters in Excel); the day is stored at UTC midnight so it never shifts. */
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = HEADER_FILL;
  row.alignment = { vertical: "middle" };
}

function styleTotal(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.fill = TOTAL_FILL;
}

/** Workbook: an "All accounts" sheet when there is more than one, then one sheet per account. */
export async function statementXlsx(st: Statement): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Life tracker";
  wb.created = st.generatedAt;
  const taken = new Set<string>();

  if (!st.single) {
    const ws = wb.addWorksheet(sheetName("All accounts", taken), { views: [{ state: "frozen", ySplit: 4 }] });
    ws.columns = [{ width: 32 }, { width: 10 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }];
    ws.addRow(["Account statement · كشف حساب"]).font = { bold: true, size: 14 };
    ws.addRow([`${st.from} to ${st.to}`, null, null, null, null, `Times in ${st.timezone}`]);
    ws.addRow([]);
    styleHeader(ws.addRow(["Account", "Currency", "Opening balance", "Money in", "Money out", "Closing balance"]));
    for (const s of st.sections) {
      const c = s.account.currency;
      ws.addRow([s.account.name, c, major(s.openingMinor, c), major(s.inMinor, c), major(s.outMinor, c), major(s.closingMinor, c)]);
    }
    for (const t of totalsByCurrency(st.sections)) {
      const c = t.currency;
      styleTotal(ws.addRow([`Total in ${c}`, c, major(t.openingMinor, c), major(t.inMinor, c), major(t.outMinor, c), major(t.closingMinor, c)]));
    }
    for (const col of [3, 4, 5, 6]) ws.getColumn(col).numFmt = MONEY;
  }

  for (const s of st.sections) accountSheet(wb, s, st, sheetName(s.account.name, taken));
  if (st.sections.length === 0) wb.addWorksheet("Statement").addRow(["No accounts to show."]);

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}

function accountSheet(wb: ExcelJS.Workbook, s: StatementSection, st: Statement, name: string) {
  const c = s.account.currency;
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 5 }] });
  ws.columns = [{ width: 12 }, { width: 7 }, { width: 38 }, { width: 20 }, { width: 30 }, { width: 15 }, { width: 15 }, { width: 16 }];
  ws.addRow([s.account.name]).font = { bold: true, size: 14 };
  ws.addRow([[s.account.bank, s.account.last4 ? `•••• ${s.account.last4}` : null, s.account.kind, c].filter(Boolean).join(" · ")]);
  ws.addRow([`${st.from} to ${st.to}`, null, null, null, null, null, null, `Times in ${st.timezone}`]);
  ws.addRow([]);
  styleHeader(ws.addRow(["Date", "Time", "Description", "Category", "Note", "Money in", "Money out", "Balance"]));
  styleTotal(ws.addRow([day(st.from), null, "Opening balance", null, null, null, null, major(s.openingMinor, c)]));
  for (const l of s.lines) {
    ws.addRow([day(l.date), l.time, l.description, l.category, l.note, l.inMinor ? major(l.inMinor, c) : null, l.outMinor ? major(l.outMinor, c) : null, major(l.balanceMinor, c)]);
  }
  styleTotal(ws.addRow([day(st.to), null, "Closing balance", null, null, major(s.inMinor, c), major(s.outMinor, c), major(s.closingMinor, c)]));
  for (const col of [6, 7, 8]) ws.getColumn(col).numFmt = MONEY;
  for (let r = 6; r <= ws.rowCount; r++) ws.getCell(r, 1).numFmt = "yyyy-mm-dd";
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: 8 } };
}
