import bidiFactory from "bidi-js";

/**
 * Arabic in the PDF. PDFKit shapes each Arabic word (letters join, right to left) but writes the words
 * of a line left to right, so "تشطيب الشقة" would come out as "الشقة تشطيب". Here a cell's text is cut
 * into pieces in visual (left to right) order, using the Unicode bidi algorithm; each piece is drawn on its own.
 */

let bidi: ReturnType<typeof bidiFactory> | null = null;
const engine = () => (bidi ??= bidiFactory());

export type BidiPiece = { text: string; rtl: boolean };

const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const STRONG_LTR = /[A-Za-z\u00C0-\u024F]/;

/** Direction of a line, from its first strong letter (Arabic or Hebrew = right to left). */
export function isRtl(text: string): boolean {
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) return true;
    if (STRONG_LTR.test(ch)) return false;
  }
  return false;
}

/** Pieces of one line in the order they appear from left to right. Spaces are pieces of their own. */
export function visualPieces(text: string): BidiPiece[] {
  if (!RTL_CHAR.test(text)) return text ? [{ text, rtl: false }] : [];
  const b = engine();
  const levels = b.getEmbeddingLevels(text, isRtl(text) ? "rtl" : "ltr");
  const order = Array.from({ length: text.length }, (_, i) => i);
  for (const [start, end] of b.getReorderSegments(text, levels)) {
    const flipped = order.slice(start, end + 1).reverse();
    order.splice(start, flipped.length, ...flipped);
  }
  const pieces: BidiPiece[] = [];
  let group: number[] = [];
  const flush = () => {
    if (!group.length) return;
    const rtl = levels.levels[group[0]!]! % 2 === 1;
    // Give each piece to PDFKit in reading order; it lays an Arabic word out right to left itself.
    const logical = [...group].sort((x, y) => x - y);
    pieces.push({ text: logical.map((i) => text[i]).join(""), rtl });
    group = [];
  };
  for (const i of order) {
    const ch = text[i]!;
    if (ch === " ") {
      flush();
      pieces.push({ text: " ", rtl: false });
      continue;
    }
    const prev = group[group.length - 1];
    if (prev !== undefined && levels.levels[prev] !== levels.levels[i]) flush();
    group.push(i);
  }
  flush();
  return pieces;
}
