import path from "node:path";
import type PDFDocument from "pdfkit";
import bidiFactory from "bidi-js";

/* Text in the reader's language for PDFs (C-EDU-103). English, Swahili, French and Luganda use pdfkit's built-in Helvetica.
   Arabic uses Noto Sans Arabic (SIL Open Font License, src/assets/fonts) and is laid out right to left here: pdfkit shapes Arabic
   but doesn't order a mixed line, so this file wraps lines itself, orders each line with the Unicode bidirectional algorithm
   (bidi-js; names, numbers and codes keep their own left-to-right order, brackets are mirrored) and draws it run by run. */

type Doc = InstanceType<typeof PDFDocument>;
type Align = "left" | "center" | "right";
export type Face = "regular" | "bold" | "italic";

const FONT_DIR = path.join(process.cwd(), "src", "assets", "fonts");
const ARABIC = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const bidi = bidiFactory();

/** One line in display order, as runs drawn left to right. A run with Arabic letters is given in reading order, since pdfkit
    reverses those itself; any other run is given as shown. Exported for tests. */
export function visualRuns(line: string): string[] {
  // A line with no Arabic at all (a school name, a motto) keeps its own left-to-right order, brackets included.
  const levels = bidi.getEmbeddingLevels(line, ARABIC.test(line) ? "rtl" : "ltr");
  const mirror = bidi.getMirroredCharactersMap(line, levels.levels);
  const order = Array.from({ length: line.length }, (_, i) => i);
  for (const [a, b] of bidi.getReorderSegments(line, levels)) order.splice(a, b - a + 1, ...order.slice(a, b + 1).reverse());
  const runs: { rtl: boolean; chars: string[] }[] = [];
  for (const i of order) {
    const rtl = (levels.levels[i] & 1) === 1;
    const c = mirror.get(i) ?? line[i];
    const last = runs[runs.length - 1];
    if (last && last.rtl === rtl) last.chars.push(c); else runs.push({ rtl, chars: [c] });
  }
  return runs.map((r) => (r.rtl && ARABIC.test(r.chars.join("")) ? r.chars.reverse().join("") : r.chars.join("")).replace(/[\u200E\u200F\u061C]/g, "")).filter(Boolean);
}

export function pdfText(doc: Doc, rtl: boolean) {
  if (rtl) {
    doc.registerFont("ar-regular", path.join(FONT_DIR, "NotoSansArabic-Regular.ttf"));
    doc.registerFont("ar-bold", path.join(FONT_DIR, "NotoSansArabic-Bold.ttf"));
  }
  const fontName = (f: Face) => rtl ? (f === "bold" ? "ar-bold" : "ar-regular") : f === "bold" ? "Helvetica-Bold" : f === "italic" ? "Helvetica-Oblique" : "Helvetica";
  const font = (f: Face, size: number, color: string) => doc.font(fontName(f)).fontSize(size).fillColor(color);

  /** Words of each line, in reading order, wrapped to the width (right-to-left text only). */
  const lines = (text: string, width: number): string[][] => {
    const space = doc.widthOfString(" ");
    const out: string[][] = [];
    for (const para of text.split("\n")) {
      let cur: string[] = []; let w = 0;
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const ww = doc.widthOfString(word);
        if (cur.length && w + space + ww > width) { out.push(cur); cur = [word]; w = ww; } else { w += (cur.length ? space : 0) + ww; cur.push(word); }
      }
      out.push(cur);
    }
    return out;
  };
  /** Draws one line (its words in reading order) in display order, aligned in the box. */
  const drawLine = (words: string[], x: number, y: number, width: number, align: Align) => {
    // pdfkit splits text at ordinary spaces (and drops spaces at the ends), which would undo the order, so spaces become no-break spaces.
    const runs = visualRuns(words.join(" ")).map((r) => r.replace(/ /g, "\u00A0"));
    const widths = runs.map((r) => doc.widthOfString(r));
    const total = widths.reduce((a, b) => a + b, 0);
    let left = align === "center" ? x + (width - total) / 2 : align === "left" ? x : x + width - total;
    runs.forEach((r, i) => { doc.text(r, left, y, { lineBreak: false }); left += widths[i]; });
  };

  return {
    rtl, font,
    /** Keeps two pieces of a line apart (in Arabic, so a Latin name and a Latin remark don't read as one phrase). */
    gap: rtl ? "\u200F   " : "   ",
    /** Height the text needs at this width, in the current font. */
    height(text: string, width: number) {
      if (!rtl) return doc.heightOfString(text || " ", { width });
      return lines(text || " ", width).length * doc.currentLineHeight(true);
    },
    /** Draws text in a box starting at (x, y); right-to-left text is right-aligned unless told otherwise. */
    at(text: string, x: number, y: number, width: number, align?: Align) {
      if (!rtl) { doc.text(text || " ", x, y, { width, align: align ?? "left" }); return; }
      const lh = doc.currentLineHeight(true);
      lines(text || " ", width).forEach((ws, i) => drawLine(ws, x, y + i * lh, width, align === "left" ? "right" : align ?? "right"));
    },
    /** Draws text at the current position and moves down past it. */
    flow(text: string, x: number, width: number, align?: Align) {
      const y = doc.y; const h = this.height(text, width);
      this.at(text, x, y, width, align);
      doc.y = y + h; doc.x = x;
    },
  };
}
