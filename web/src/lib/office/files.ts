/* One way in and one way out for files made in other programs (C-EDU-130), used by the Office screens, the developer API and
   linked accounts, so all three treat a file the same way. Pure: no database, no network. */
import { CELL_MAX, CODE_PART_MAX, DOC_MAX, POINT_MAX, SHEET_COLS, SHEET_ROWS, SLIDES_MAX, SLIDE_POINTS, SLIDE_TITLE_MAX, type CodeContent, type FileKind, type Slide } from "../workspace-rules";
import type { Note } from "./notes";
import { OPEN_MAX_BYTES, OfficeFileError } from "./package";
import { readDocx, writeDocx } from "./docx";
import { readPptx, writePptx } from "./pptx";
import { readXlsx, writeXlsx } from "./xlsx";

/** What the file picker offers. */
export const OPEN_ACCEPT = ".docx,.xlsx,.pptx,.txt,.md,.html,.htm,.css,.js";
/** The biggest file content a save can carry (server actions take 1 MB). */
export const CONTENT_MAX = 900_000;

export type Opened = { kind: FileKind; title: string; content: unknown; notes: Note[]; /** The workbook's sheets, and which one this is. */ sheets?: string[]; sheet?: string };

export const extOf = (name: string) => /\.([a-z0-9]{1,8})$/i.exec(name.trim())?.[1].toLowerCase() ?? "";
const titleOf = (name: string) => name.trim().replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]{1,8}$/i, "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, 120) || "File";

const text = (b: Uint8Array) => {
  if (b.length > OPEN_MAX_BYTES) throw new OfficeFileError("too_big", [OPEN_MAX_BYTES / 1024 / 1024]);
  const enc = b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : b[0] === 0xfe && b[1] === 0xff ? "utf-16be" : "utf-8";
  const s = new TextDecoder(enc).decode(b).replace(/\r\n?/g, "\n");
  if (s.includes("\u0000")) throw new OfficeFileError("damaged");
  return s;
};
const doc = (markdown: string) => { if (markdown.length > DOC_MAX) throw new OfficeFileError("doc_long", [markdown.length.toLocaleString("en-GB"), DOC_MAX.toLocaleString("en-GB")]); return { markdown }; };
const code = (part: Partial<CodeContent>): CodeContent => {
  const c: CodeContent = { lang: "web", html: "", css: "", js: "", ...part };
  const n = Math.max(c.html.length, c.css.length, c.js.length);
  if (n > CODE_PART_MAX) throw new OfficeFileError("code_long", [n.toLocaleString("en-GB"), CODE_PART_MAX.toLocaleString("en-GB")]);
  return c;
};

/** Reads a file into an EDUCOM document, spreadsheet, deck or code file. For a workbook, `sheet` picks the sheet (the first when missing). */
export function openFile(name: string, bytes: Uint8Array, sheet?: string): Opened {
  const out = open(name, bytes, sheet);
  if (JSON.stringify(out.content).length > CONTENT_MAX) throw new OfficeFileError("too_much");
  return out;
}
function open(name: string, bytes: Uint8Array, sheet?: string): Opened {
  const ext = extOf(name), title = titleOf(name);
  if (["docx", "docm", "dotx"].includes(ext)) { const r = readDocx(bytes); return { kind: "doc", title, content: doc(r.markdown), notes: r.notes }; }
  if (["xlsx", "xlsm", "xltx"].includes(ext)) {
    const wb = readXlsx(bytes, { rows: SHEET_ROWS, cols: SHEET_COLS, cell: CELL_MAX }), r = wb.read(sheet);
    return { kind: "sheet", title: wb.sheets.length > 1 ? `${title} - ${r.name}`.slice(0, 120) : title, content: { cells: r.cells }, notes: r.notes, sheets: wb.sheets, sheet: r.name };
  }
  if (["pptx", "pptm", "ppsx", "potx"].includes(ext)) { const r = readPptx(bytes, { slides: SLIDES_MAX, title: SLIDE_TITLE_MAX, points: SLIDE_POINTS, point: POINT_MAX }); return { kind: "slides", title, content: { slides: r.slides }, notes: r.notes }; }
  if (["doc", "xls", "ppt", "rtf", "odt", "ods", "odp"].includes(ext)) throw new OfficeFileError("old_type");
  if (ext === "csv" || ext === "tsv") throw new OfficeFileError("csv");
  if (["txt", "md", "markdown"].includes(ext)) return { kind: "doc", title, content: doc(text(bytes)), notes: [] };
  if (ext === "html" || ext === "htm") return { kind: "code", title, content: code({ html: text(bytes) }), notes: [] };
  if (ext === "css") return { kind: "code", title, content: code({ css: text(bytes) }), notes: [] };
  if (ext === "js" || ext === "mjs") return { kind: "code", title, content: code({ lang: "js", js: text(bytes) }), notes: [] };
  throw new OfficeFileError("unknown_type");
}

/** The names of the visible sheets, so a person can choose one before anything is opened. Empty for other files. */
export function sheetsIn(name: string, bytes: Uint8Array): string[] {
  return ["xlsx", "xlsm", "xltx"].includes(extOf(name)) ? readXlsx(bytes, { rows: SHEET_ROWS, cols: SHEET_COLS, cell: CELL_MAX }).sheets : [];
}

export const safeName = (t: string) => (t.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "").slice(0, 80).trim() || "file");
export const OFFICE_TYPE = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
} as const;

/** A document, spreadsheet or deck as a Word, Excel or PowerPoint file; null for the kinds Office has no file for. */
export function officeFile(kind: FileKind, title: string, content: unknown): { ext: keyof typeof OFFICE_TYPE; contentType: string; fileName: string; bytes: Uint8Array } | null {
  const o = content as Record<string, unknown>;
  const make = (ext: keyof typeof OFFICE_TYPE, bytes: Uint8Array) => ({ ext, contentType: OFFICE_TYPE[ext], fileName: `${safeName(title)}.${ext}`, bytes });
  if (kind === "doc") return make("docx", writeDocx(title, String(o.markdown ?? "")));
  if (kind === "sheet") return make("xlsx", writeXlsx(title, (o.cells as string[][]) ?? []));
  if (kind === "slides") return make("pptx", writePptx(title, (o.slides as Slide[]) ?? []));
  return null;
}
