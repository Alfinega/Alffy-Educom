/* Excel workbooks to and from EDUCOM's spreadsheets (C-EDU-130). Formulas travel both ways when EDUCOM and Excel agree on
   them; one that EDUCOM can't work out, or works out differently, comes in as the result Excel last saved. Pure. */
import { CORE_TYPE, OfficeFileError, REL, ROOT_RELS, XML_HEAD, attr, buildPackage, coreXml, escapeXml, kid, kidsOf, mainPart, openPackage, parseXml, relId, relsOf, relsXml, textIn, typesXml, type El, type Parts } from "./package";
import { ERR, colName, display, evaluate, type Value } from "../sheet-eval";
import type { Note } from "./notes";

export type SheetLimits = { rows: number; cols: number; cell: number };
export type Workbook = { sheets: string[]; read(name?: string): { name: string; cells: string[][]; notes: Note[] } };

/* ---------- Reading ---------- */

const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
const isDateFormat = (code: string) => /[ymdhs]/i.test(code.replace(/"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]|_.|\*./gi, "")) && !/^general$/i.test(code);

const pad = (n: number) => String(n).padStart(2, "0");
/** An Excel date number as 2026-02-08, 2026-02-08 14:30 or 14:30. */
export function serialToText(v: number, base1904: boolean): string {
  let days = Math.floor(v), mins = Math.round((v - days) * 1440);
  if (mins === 1440) { days++; mins = 0; }
  const time = `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
  if (days === 0 && !base1904) return time;
  // Excel counts a 29 February 1900 that never was, so days before March 1900 are one off.
  const d = new Date((base1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, days < 60 ? 31 : 30)) + days * 86400_000);
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return mins ? `${date} ${time}` : date;
}

const richText = (e: El): string => e.kids.map((k) => (typeof k === "string" ? "" : k.name === "t" ? textIn(k) : k.name === "r" ? richText(k) : "")).join("");
const at = (ref: string): { r: number; c: number } | null => {
  const m = /^([A-Z]{1,3})(\d{1,7})$/.exec(ref);
  if (!m) return null;
  let c = 0;
  for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
  return { r: Number(m[2]) - 1, c: c - 1 };
};
/** Runs f over the parts of a formula outside "quoted text". */
const outsideQuotes = (f: string, fn: (x: string) => string) => f.split(/("(?:[^"]|"")*")/).map((x, i) => (i % 2 ? x : fn(x))).join("");
/** A filled-down formula is saved once and shared; this moves its references to where the copy sits. */
export function shiftFormula(f: string, dr: number, dc: number): string {
  return outsideQuotes(f, (x) => x.replace(/(?<![A-Za-z0-9_.$])(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(.])/g, (m, ca: string, col: string, ra: string, row: string) => {
    const p = at(col + row)!, c = ca ? p.c : p.c + dc, r = ra ? p.r : p.r + dr;
    return c < 0 || r < 0 ? "#REF!" : `${ca}${colName(c)}${ra}${r + 1}`;
  }));
}

export function readXlsx(bytes: Uint8Array, limits: SheetLimits): Workbook {
  const pkg = openPackage(bytes), main = mainPart(pkg, "xl/workbook.xml"), rels = relsOf(pkg, main), wb = parseXml(pkg.text(main)!);
  if (wb.name !== "workbook") throw new OfficeFileError("damaged");
  const byType = (type: string) => { const p = [...rels.values()].find((r) => r.type === type && !r.external)?.target, x = p && pkg.text(p); return x ? parseXml(x) : null; };
  const all = kidsOf(kid(wb, "sheets"), "sheet").map((x) => ({ name: attr(x, "name") ?? "Sheet", hidden: (attr(x, "state") ?? "visible") !== "visible", part: rels.get(relId(x) ?? "")?.target ?? "" }))
    .filter((x) => pkg.has(x.part) && !/chartsheets\//.test(x.part));
  const shown = all.filter((x) => !x.hidden);
  if (!shown.length) throw new OfficeFileError("no_sheets");
  const shared = kidsOf(byType("sharedStrings"), "si").map(richText);
  const styles = byType("styles"), custom = new Map(kidsOf(kid(styles, "numFmts"), "numFmt").map((f) => [Number(attr(f, "numFmtId")), attr(f, "formatCode") ?? ""]));
  const dateStyle = kidsOf(kid(styles, "cellXfs"), "xf").map((x) => { const id = Number(attr(x, "numFmtId") ?? 0); return custom.has(id) ? isDateFormat(custom.get(id)!) : DATE_IDS.has(id); });
  const b1904 = ["1", "true"].includes(attr(kid(wb, "workbookPr"), "date1904") ?? "");
  return {
    sheets: shown.map((x) => x.name),
    read(name) {
      const pick = name ? shown.find((x) => x.name === name) : shown[0];
      if (!pick) throw new OfficeFileError("sheet_missing", [name!]);
      return { name: pick.name, ...readSheet(pkg, pick.part, shared, dateStyle, b1904, limits) };
    },
  };
}

function readSheet(pkg: Parts, part: string, shared: string[], dateStyle: boolean[], b1904: boolean, limits: SheetLimits): { cells: string[][]; notes: Note[] } {
  const ws = parseXml(pkg.text(part)!);
  const got: { r: number; c: number; text: string; formula?: string; saved?: Value }[] = [];
  const masters = new Map<string, { f: string; r: number; c: number }>();
  let r = -1;
  for (const row of kidsOf(kid(ws, "sheetData"), "row")) {
    r = attr(row, "r") ? Number(attr(row, "r")) - 1 : r + 1;
    let c = -1;
    for (const x of kidsOf(row, "c")) {
      const p = at((attr(x, "r") ?? "").toUpperCase());
      c = p ? p.c : c + 1;
      const type = attr(x, "t") ?? "n", v = kid(x, "v"), raw = v ? textIn(v) : "";
      let value: Value = "", text = "";
      if (type === "s") value = text = shared[Number(raw)] ?? "";
      else if (type === "inlineStr") value = text = richText(kid(x, "is") ?? { name: "", attrs: {}, kids: [] });
      else if (type === "str" || type === "e") value = text = raw;
      else if (type === "b") { value = raw === "1"; text = value ? "TRUE" : "FALSE"; }
      else if (type === "d") value = text = raw.replace("T00:00:00", "").replace("T", " ").replace(/(\.\d+)?Z?$/, "");
      else if (raw !== "") {
        const n = Number(raw);
        if (Number.isFinite(n) && dateStyle[Number(attr(x, "s") ?? 0)] && n >= 0 && n < 2958466) value = text = serialToText(n, b1904);
        else if (Number.isFinite(n)) { value = n; text = plainNumber(n); }
        else value = text = raw;
      }
      const f = kid(x, "f");
      let formula: string | undefined;
      if (f) {
        const kind = attr(f, "t") ?? "normal", src = textIn(f), si = attr(f, "si");
        if (kind === "shared" && si != null) {
          if (src) { masters.set(si, { f: src, r, c }); formula = src; }
          else { const m = masters.get(si); if (m) formula = shiftFormula(m.f, r - m.r, c - m.c); }
        } else if (kind === "normal" && src) formula = src;
        if (formula) formula = `=${outsideQuotes(formula, (y) => y.replace(/_xlfn\.(_xlws\.)?/g, ""))}`;
        else if (f) formula = "=?"; // array and data-table formulas: EDUCOM keeps their result
      }
      if (text === "" && !formula) continue;
      // Some programs save a formula with no result. If EDUCOM can't run it, the formula itself is shown as text.
      if (f && text === "" && type !== "str" && formula !== "=?") text = `'${formula}`;
      // Text that only looks like a formula stays text.
      got.push({ r, c, text: !f && text.trimStart().startsWith("=") ? `'${text}` : text, formula, saved: v && (raw !== "" || type === "str") ? value : undefined });
    }
  }
  if (!got.length) return { cells: Array.from({ length: 20 }, () => Array<string>(8).fill("")), notes: [] };
  const rows = Math.max(...got.map((x) => x.r)) + 1, cols = Math.max(...got.map((x) => x.c)) + 1;
  if (rows > limits.rows || cols > limits.cols) throw new OfficeFileError("sheet_size", [rows, cols, limits.rows, limits.cols]);
  const grid = Array.from({ length: rows }, () => Array<string>(cols).fill(""));
  for (const x of got) {
    grid[x.r][x.c] = x.formula ?? x.text;
    if (grid[x.r][x.c].length > limits.cell) { if (x.formula) grid[x.r][x.c] = x.text; if (grid[x.r][x.c].length > limits.cell) throw new OfficeFileError("cell_long", [`${colName(x.c)}${x.r + 1}`, limits.cell]); }
  }
  // Formulas: first those EDUCOM can't run, then any whose answer differs from the one Excel saved.
  let fixed = 0;
  const formulas = got.filter((x) => x.formula);
  if (formulas.length) {
    const broken = new Set<string>([ERR.syntax, ERR.name]);
    let now = evaluate(grid);
    for (const x of formulas) if (broken.has(String(now[x.r][x.c])) || x.formula === "=?") { grid[x.r][x.c] = x.text; fixed++; }
    now = evaluate(grid);
    for (const x of formulas) if (grid[x.r][x.c].startsWith("=") && x.saved !== undefined && !same(now[x.r][x.c], x.saved)) { grid[x.r][x.c] = x.text; fixed++; }
  }
  const notes: Note[] = [];
  if (fixed) notes.push({ code: "formulas_fixed", n: [fixed] });
  const merged = kidsOf(kid(ws, "mergeCells"), "mergeCell").length;
  if (merged) notes.push({ code: "merged", n: [merged] });
  const pics = [...relsOf(pkg, part).values()].filter((x) => x.type === "drawing" && !x.external).reduce((n, x) => n + (pkg.text(x.target)?.match(/<(?:\w+:)?(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)[\s>]/g)?.length ?? 0), 0);
  if (pics) notes.push({ code: "pictures", n: [pics] });
  return { cells: grid, notes };
}
/** 0.1+0.2 is saved as 0.30000000000000004; people see 0.3. */
const plainNumber = (n: number) => String(Number(n.toPrecision(15)));
function same(a: Value, b: Value): boolean {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  if (typeof a === "boolean" || typeof b === "boolean") return display(a) === display(b) || Number(a) === Number(b);
  return String(a) === String(b);
}

/* ---------- Writing ---------- */

/** EDUCOM's formula in the form Excel saves. Only formulas EDUCOM itself can run are ever written, so nothing else can hide in one. */
const forExcel = (f: string) => outsideQuotes(f.trim().slice(1), (x) => x.replace(/;/g, ",").replace(/\bCONCAT(?=\s*\()/gi, "_xlfn.CONCAT").replace(/\b[a-z]+[a-z0-9]*(?=\s*\()|\$?\b[a-z]{1,2}\$?\d{1,4}\b/gi, (m) => (m.startsWith("_xlfn") ? m : m.toUpperCase())));

export function sheetName(title: string): string {
  const n = title.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().replace(/^'+|'+$/g, "").slice(0, 31).trim();
  return !n || /^history$/i.test(n) ? "Sheet1" : n;
}

export function writeXlsx(title: string, cells: string[][]): Uint8Array {
  const values = evaluate(cells), cols = Math.max(1, ...cells.map((r) => r.length));
  let last = cells.length; // empty rows at the end aren't written
  while (last > 0 && cells[last - 1].every((c) => !c.trim())) last--;
  const widths = Array.from({ length: cols }, (_, c) => Math.min(60, Math.max(9, ...values.slice(0, 200).map((r) => display(r[c] ?? "").split("\n").reduce((m, l) => Math.max(m, l.length), 0) + 2))));
  const cell = (raw: string, v: Value, ref: string): string => {
    if (raw === "" || raw == null) return "";
    const isF = raw.trim().startsWith("="), bad = v === ERR.syntax || v === ERR.name || v === ERR.cycle;
    const f = isF && !bad ? `<f>${escapeXml(forExcel(raw))}</f>` : "";
    if (typeof v === "number") return Number.isFinite(v) ? `<c r="${ref}">${f}<v>${v}</v></c>` : `<c r="${ref}" t="e">${f}<v>#NUM!</v></c>`;
    if (typeof v === "boolean") return `<c r="${ref}" t="b">${f}<v>${v ? 1 : 0}</v></c>`;
    if (f) return Object.values(ERR).includes(v as never) ? `<c r="${ref}" t="e">${f}<v>${escapeXml(v)}</v></c>` : `<c r="${ref}" t="str">${f}<v>${escapeXml(v)}</v></c>`;
    // A text cell is never run by Excel, whatever it starts with. The quote mark EDUCOM uses to keep "=…" as text isn't needed there.
    const text = isF ? raw : /^'\s*=/.test(raw) ? raw.slice(1) : raw;
    return `<c r="${ref}" t="inlineStr"${/\n/.test(text) ? ' s="1"' : ""}><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
  };
  const rows = cells.slice(0, last).map((row, r) => { const x = row.map((c, i) => cell(c, values[r]?.[i] ?? "", `${colName(i)}${r + 1}`)).join(""); return x ? `<row r="${r + 1}">${x}</row>` : ""; }).join("");
  const S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", rtl = cells.flat().find((c) => /\p{L}/u.test(c));
  return buildPackage({
    "[Content_Types].xml": typesXml([["xl/workbook.xml", "officedocument.spreadsheetml.sheet.main"], ["xl/worksheets/sheet1.xml", "officedocument.spreadsheetml.worksheet"], ["xl/styles.xml", "officedocument.spreadsheetml.styles"], CORE_TYPE]),
    "_rels/.rels": ROOT_RELS("xl/workbook.xml"),
    "docProps/core.xml": coreXml(title),
    "xl/workbook.xml": `${XML_HEAD}<workbook xmlns="${S}" xmlns:r="${REL}"><sheets><sheet name="${escapeXml(sheetName(title))}" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    "xl/_rels/workbook.xml.rels": relsXml([{ id: "rId1", type: "worksheet", target: "worksheets/sheet1.xml" }, { id: "rId2", type: "styles", target: "styles.xml" }]),
    "xl/worksheets/sheet1.xml": `${XML_HEAD}<worksheet xmlns="${S}"><sheetViews><sheetView workbookViewId="0"${rtl && /[\u0590-\u08FF]/.test(rtl) ? ' rightToLeft="1"' : ""}/></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData></worksheet>`,
    "xl/styles.xml": `${XML_HEAD}<styleSheet xmlns="${S}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  });
}
