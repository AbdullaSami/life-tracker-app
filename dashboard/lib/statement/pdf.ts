import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { formatMoney } from "@life/domain";
import { visualPieces } from "./bidi";
import { totalsByCurrency, type Statement, type StatementSection } from "./build";

/** IBM Plex Sans Arabic has Arabic and Latin letters, so one font covers every name in the app. */
const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
const REGULAR = path.join(FONT_DIR, "IBMPlexSansArabic-Regular.ttf");
const BOLD = path.join(FONT_DIR, "IBMPlexSansArabic-SemiBold.ttf");

const PAGE = { size: "A4" as const, margin: 36 };
const INK = "#1d1b16";
const MUTED = "#6b665c";
const RULE = "#d9d4c7";
const STRIPE = "#f6f3ec";
const ACCENT = "#1f5f5b";

type Doc = InstanceType<typeof PDFDocument>;
type Align = "left" | "right";

const amount = (minor: number, currency: string) => formatMoney(minor, currency, { currency: false, decimals: "always" });
const blank = (minor: number, currency: string) => (minor ? amount(minor, currency) : "");

/** Cut text so it fits a width, with an ellipsis. */
function fit(doc: Doc, text: string, width: number): string {
  if (doc.widthOfString(text) <= width) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (doc.widthOfString(text.slice(0, mid) + "…") <= width) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + "…";
}

/** One line of text in a box, with Arabic words in the right order. */
function cell(doc: Doc, raw: string, x: number, y: number, width: number, align: Align = "left") {
  const text = fit(doc, raw.replace(/\s+/g, " ").trim(), width);
  if (!text) return;
  const pieces = visualPieces(text);
  const total = pieces.reduce((w, p) => w + doc.widthOfString(p.text), 0);
  let cx = align === "right" ? x + width - total : x;
  for (const p of pieces) {
    const w = doc.widthOfString(p.text);
    if (p.text !== " ") doc.text(p.text, cx, y, { lineBreak: false });
    cx += w;
  }
}

const COLS = [
  { key: "date", label: "Date", width: 62, align: "left" as Align },
  { key: "description", label: "Description", width: 170 },
  { key: "category", label: "Category", width: 86 },
  { key: "in", label: "Money in", width: 66, align: "right" as Align },
  { key: "out", label: "Money out", width: 66, align: "right" as Align },
  { key: "balance", label: "Balance", width: 73, align: "right" as Align },
];
const PAD = 4;
const ROW = 17;

export async function statementPdf(st: Statement): Promise<Buffer> {
  const doc = new PDFDocument({ size: PAGE.size, margin: PAGE.margin, font: REGULAR, bufferPages: true, info: { Title: "Account statement", Creator: "Life tracker" } });
  doc.registerFont("regular", REGULAR);
  doc.registerFont("bold", BOLD);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = PAGE.margin;
  const width = doc.page.width - PAGE.margin * 2;
  const bottom = () => doc.page.height - PAGE.margin - 24;
  let y = PAGE.margin;

  // Title
  doc.font("bold").fontSize(18).fillColor(INK);
  cell(doc, "Account statement", left, y, width / 2);
  cell(doc, "كشف حساب", left + width / 2, y, width / 2, "right");
  y += 26;
  doc.font("regular").fontSize(9.5).fillColor(MUTED);
  cell(doc, `${st.from} to ${st.to} · times in ${st.timezone}`, left, y, width * 0.65);
  cell(doc, `Made ${st.generatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`, left + width * 0.65, y, width * 0.35, "right");
  y += 22;

  if (!st.sections.length) {
    doc.fontSize(11).fillColor(INK);
    cell(doc, "No accounts to show.", left, y, width);
  }

  if (!st.single && st.sections.length) y = overview(doc, st, left, y, width);

  for (const [i, section] of st.sections.entries()) {
    if (i > 0 || !st.single) {
      if (y + 140 > bottom()) {
        doc.addPage();
        y = PAGE.margin;
      } else y += 18;
    }
    y = sectionBlock(doc, section, st.from, left, y, width, bottom);
  }

  // Page numbers
  const range = doc.bufferedPageRange();
  for (let p = range.start; p < range.start + range.count; p++) {
    doc.switchToPage(p);
    doc.font("regular").fontSize(8).fillColor(MUTED);
    cell(doc, `Page ${p + 1} of ${range.count}`, left, doc.page.height - PAGE.margin - 8, width, "right");
  }
  doc.end();
  return done;
}

/** Every account on one table: opening, in, out, closing. */
function overview(doc: Doc, st: Statement, left: number, y: number, width: number): number {
  const cols = [
    { label: "Account", width: width - 4 * 90 - 56 },
    { label: "Currency", width: 56 },
    { label: "Opening", width: 90, align: "right" as Align },
    { label: "Money in", width: 90, align: "right" as Align },
    { label: "Money out", width: 90, align: "right" as Align },
    { label: "Closing", width: 90, align: "right" as Align },
  ];
  doc.font("bold").fontSize(11).fillColor(INK);
  cell(doc, "All accounts", left, y, width);
  y += 18;
  y = headerRow(doc, cols, left, y, width);
  doc.font("regular").fontSize(8.5);
  const rows = st.sections.map((s) => [s.account.name, s.account.currency, amount(s.openingMinor, s.account.currency), blank(s.inMinor, s.account.currency), blank(s.outMinor, s.account.currency), amount(s.closingMinor, s.account.currency)]);
  for (const [i, r] of rows.entries()) {
    if (i % 2 === 1) doc.rect(left, y, width, ROW).fill(STRIPE);
    doc.fillColor(INK);
    drawRow(doc, cols, r, left, y);
    y += ROW;
  }
  doc.font("bold");
  for (const t of totalsByCurrency(st.sections)) {
    doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.6).strokeColor(RULE).stroke();
    doc.fillColor(INK);
    drawRow(doc, cols, [`Total in ${t.currency}`, t.currency, amount(t.openingMinor, t.currency), blank(t.inMinor, t.currency), blank(t.outMinor, t.currency), amount(t.closingMinor, t.currency)], left, y);
    y += ROW;
  }
  doc.font("regular");
  return y + 6;
}

function headerRow(doc: Doc, cols: { label: string; width: number; align?: Align }[], left: number, y: number, width: number): number {
  doc.rect(left, y, width, ROW).fill(ACCENT);
  doc.font("bold").fontSize(8.5).fillColor("#ffffff");
  let x = left;
  for (const c of cols) {
    cell(doc, c.label, x + PAD, y + 3.5, c.width - PAD * 2, c.align);
    x += c.width;
  }
  doc.font("regular").fillColor(INK);
  return y + ROW;
}

function drawRow(doc: Doc, cols: { width: number; align?: Align }[], values: string[], left: number, y: number) {
  let x = left;
  for (const [i, c] of cols.entries()) {
    cell(doc, values[i] ?? "", x + PAD, y + 3.5, c.width - PAD * 2, c.align);
    x += c.width;
  }
}

function sectionBlock(doc: Doc, s: StatementSection, from: string, left: number, y: number, width: number, bottom: () => number): number {
  const cur = s.account.currency;
  const sub = [s.account.bank, s.account.last4 ? `•••• ${s.account.last4}` : null, s.account.kind, cur, s.account.archived ? "archived" : null].filter(Boolean).join(" · ");

  doc.font("bold").fontSize(13).fillColor(INK);
  cell(doc, s.account.name, left, y, width);
  y += 18;
  doc.font("regular").fontSize(9).fillColor(MUTED);
  cell(doc, sub, left, y, width);
  y += 16;

  // Four figures
  const boxW = width / 4;
  const figures: [string, number][] = [
    ["Opening balance", s.openingMinor],
    ["Money in", s.inMinor],
    ["Money out", s.outMinor],
    ["Closing balance", s.closingMinor],
  ];
  for (const [i, [label, minor]] of figures.entries()) {
    const x = left + i * boxW;
    doc.font("regular").fontSize(8).fillColor(MUTED);
    cell(doc, label, x, y, boxW - 8);
    doc.font("bold").fontSize(11.5).fillColor(INK);
    cell(doc, `${amount(minor, cur)} ${cur}`, x, y + 11, boxW - 8);
  }
  y += 34;

  const tableHeader = () => {
    y = headerRow(doc, COLS, left, y, width);
    doc.fontSize(8.5);
  };
  tableHeader();

  const line = (values: string[], opts: { stripe?: boolean; bold?: boolean } = {}) => {
    if (y + ROW > bottom()) {
      doc.addPage();
      y = PAGE.margin;
      doc.font("regular").fontSize(8.5).fillColor(MUTED);
      cell(doc, `${s.account.name} (continued)`, left, y, width);
      y += 14;
      tableHeader();
    }
    if (opts.stripe) doc.rect(left, y, width, ROW).fill(STRIPE);
    doc.font(opts.bold ? "bold" : "regular").fillColor(INK);
    drawRow(doc, COLS, values, left, y);
    y += ROW;
  };

  line([from, "Opening balance", "", "", "", amount(s.openingMinor, cur)], { bold: true });
  if (!s.lines.length) {
    doc.font("regular").fillColor(MUTED);
    cell(doc, "No transactions in this period.", left + PAD, y + 3.5, width);
    y += ROW;
  }
  for (const [i, l] of s.lines.entries()) {
    const description = l.note ? `${l.description} · ${l.note}` : l.description;
    line([l.date, description, l.category, blank(l.inMinor, cur), blank(l.outMinor, cur), amount(l.balanceMinor, cur)], { stripe: i % 2 === 0 });
  }
  doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.6).strokeColor(RULE).stroke();
  line(["", "Closing balance", "", blank(s.inMinor, cur), blank(s.outMinor, cur), amount(s.closingMinor, cur)], { bold: true });
  return y;
}
