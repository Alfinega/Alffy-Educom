/* Office suite (C-EDU-084): documents, spreadsheets and slide decks kept as JSON. Pure rules; no database here. */
import { cellLines, inlineHtml, parseMarkdown } from "./office/markdown";

export const FILE_KINDS = ["doc", "sheet", "slides", "code", "design"] as const;
export type FileKind = (typeof FILE_KINDS)[number];
export const KIND_LABEL: Record<string, string> = { doc: "Document", sheet: "Spreadsheet", slides: "Slides", code: "Code", design: "Design" };

export const DOC_MAX = 200_000;
/* Raised from 200 rows and 1,000 characters so real school workbooks open whole (C-EDU-130). */
export const SHEET_ROWS = 1000, SHEET_COLS = 26, CELL_MAX = 5000;
export const SLIDES_MAX = 60, SLIDE_TITLE_MAX = 200, SLIDE_POINTS = 12, POINT_MAX = 300;
export const VERSIONS_KEPT = 20;

export type DocContent = { markdown: string };
export type SheetContent = { cells: string[][] };
export type Slide = { title: string; points: string[]; layout: "title" | "points" };
export type SlidesContent = { slides: Slide[] };

/* Code files (C-EDU-085): a small web page (HTML, CSS, JavaScript) or plain JavaScript. Runs only in the reader's browser, in a sandbox. */
export const CODE_LANGS = ["web", "js"] as const;
export type CodeLang = (typeof CODE_LANGS)[number];
export const CODE_PART_MAX = 100_000;
export type CodeContent = { lang: CodeLang; html: string; css: string; js: string };

/* Design files (C-EDU-085): shapes and text on a canvas, kept as numbers and words (no pictures uploaded). */
export const SHAPE_TYPES = ["rect", "ellipse", "line", "text"] as const;
export type ShapeType = (typeof SHAPE_TYPES)[number];
export type Shape = { id: string; type: ShapeType; x: number; y: number; w: number; h: number; fill: string; stroke: string; strokeWidth: number; rotation: number; text: string; fontSize: number; bold: boolean };
export type DesignContent = { width: number; height: number; background: string; shapes: Shape[] };
export const DESIGN_SHAPES = 300, DESIGN_TEXT_MAX = 500, DESIGN_SIZE_MIN = 100, DESIGN_SIZE_MAX = 4000;
export const DESIGN_PRESETS: { key: string; label: string; width: number; height: number }[] = [
  { key: "a4", label: "A4 poster (portrait)", width: 794, height: 1123 },
  { key: "a4l", label: "A4 (landscape)", width: 1123, height: 794 },
  { key: "slide", label: "Slide 16:9", width: 1280, height: 720 },
  { key: "square", label: "Social post (square)", width: 1080, height: 1080 },
  { key: "cert", label: "Certificate", width: 1123, height: 794 },
];
const COLOUR = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|none|transparent)$/;
export const isColour = (c: unknown): c is string => typeof c === "string" && COLOUR.test(c);
const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export function emptyContent(kind: FileKind): unknown {
  if (kind === "doc") return { markdown: "" };
  if (kind === "sheet") return { cells: Array.from({ length: 20 }, () => Array.from({ length: 8 }, () => "")) };
  if (kind === "slides") return { slides: [{ title: "Title", points: [], layout: "title" }] };
  if (kind === "code") return { lang: "web", html: "<h1>Hello</h1>\n<p id=\"out\"></p>", css: "body { font-family: sans-serif; }", js: "document.getElementById(\"out\").textContent = \"It works.\";\nconsole.log(2 + 2);" };
  if (kind === "design") return { width: 794, height: 1123, background: "#ffffff", shapes: [] };
  return {};
}

export function titleRefusal(title: string): string | null {
  const n = title.trim().length;
  return n < 1 ? "Give it a name." : n > 120 ? "Keep the name under 120 characters." : null;
}

/** Checks and tidies what a person saves. Returns the content to store, or why it can't be saved. */
export function cleanContent(kind: FileKind, input: unknown): { ok: true; content: unknown } | { ok: false; error: string } {
  const o = (input ?? {}) as Record<string, unknown>;
  if (kind === "doc") {
    if (typeof o.markdown !== "string") return { ok: false, error: "The document didn't come through." };
    if (o.markdown.length > DOC_MAX) return { ok: false, error: `Documents can be up to ${DOC_MAX.toLocaleString("en-GB")} characters.` };
    return { ok: true, content: { markdown: o.markdown } };
  }
  if (kind === "sheet") {
    if (!Array.isArray(o.cells)) return { ok: false, error: "The spreadsheet didn't come through." };
    if (o.cells.length > SHEET_ROWS) return { ok: false, error: `Spreadsheets can have up to ${SHEET_ROWS} rows.` };
    const cells: string[][] = [];
    for (const row of o.cells) {
      if (!Array.isArray(row) || row.length > SHEET_COLS) return { ok: false, error: `Spreadsheets can have up to ${SHEET_COLS} columns (A to Z).` };
      const r = row.map((c) => (c == null ? "" : String(c)));
      if (r.some((c) => c.length > CELL_MAX)) return { ok: false, error: `A cell can hold up to ${CELL_MAX.toLocaleString("en-GB")} characters.` };
      cells.push(r);
    }
    return { ok: true, content: { cells } };
  }
  if (kind === "slides") {
    if (!Array.isArray(o.slides) || !o.slides.length) return { ok: false, error: "A deck needs at least one slide." };
    if (o.slides.length > SLIDES_MAX) return { ok: false, error: `A deck can have up to ${SLIDES_MAX} slides.` };
    const slides: Slide[] = [];
    for (const raw of o.slides as Record<string, unknown>[]) {
      const title = String(raw?.title ?? "");
      const points = Array.isArray(raw?.points) ? (raw.points as unknown[]).map((p) => String(p ?? "")).filter((p) => p.trim()) : [];
      if (title.length > SLIDE_TITLE_MAX) return { ok: false, error: `Slide titles can be up to ${SLIDE_TITLE_MAX} characters.` };
      if (points.length > SLIDE_POINTS || points.some((p) => p.length > POINT_MAX)) return { ok: false, error: `A slide can have up to ${SLIDE_POINTS} points of ${POINT_MAX} characters.` };
      slides.push({ title, points, layout: raw?.layout === "title" ? "title" : "points" });
    }
    return { ok: true, content: { slides } };
  }
  if (kind === "code") {
    const lang = o.lang ?? "web";
    if (!CODE_LANGS.includes(lang as CodeLang)) return { ok: false, error: "Code can be a web page or JavaScript." };
    const parts = { html: o.html ?? "", css: o.css ?? "", js: o.js ?? "" };
    for (const [k, v] of Object.entries(parts)) {
      if (typeof v !== "string") return { ok: false, error: `The ${k.toUpperCase()} didn't come through.` };
      if (v.length > CODE_PART_MAX) return { ok: false, error: `Each part of the code can be up to ${CODE_PART_MAX.toLocaleString("en-GB")} characters.` };
    }
    return { ok: true, content: { lang, ...(parts as unknown as Record<string, string>) } };
  }
  if (kind === "design") {
    const width = Math.round(Number(o.width)), height = Math.round(Number(o.height));
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < DESIGN_SIZE_MIN || height < DESIGN_SIZE_MIN || width > DESIGN_SIZE_MAX || height > DESIGN_SIZE_MAX) return { ok: false, error: `The canvas can be ${DESIGN_SIZE_MIN} to ${DESIGN_SIZE_MAX} pixels each way.` };
    if (!isColour(o.background)) return { ok: false, error: "Pick a background colour like #ffffff." };
    if (!Array.isArray(o.shapes)) return { ok: false, error: "The design didn't come through." };
    if (o.shapes.length > DESIGN_SHAPES) return { ok: false, error: `A design can have up to ${DESIGN_SHAPES} shapes.` };
    const shapes: Shape[] = [];
    for (const [i, raw] of (o.shapes as Record<string, unknown>[]).entries()) {
      const type = raw?.type as ShapeType;
      if (!SHAPE_TYPES.includes(type)) return { ok: false, error: `Shape ${i + 1} isn't a rectangle, ellipse, line or text.` };
      const text = String(raw?.text ?? "");
      if (text.length > DESIGN_TEXT_MAX) return { ok: false, error: `Text can be up to ${DESIGN_TEXT_MAX} characters.` };
      const fill = raw?.fill ?? "none", stroke = raw?.stroke ?? "none";
      if (!isColour(fill) || !isColour(stroke)) return { ok: false, error: `Shape ${i + 1} has a colour EDUCOM can't use. Use #rrggbb.` };
      const lim = 2 * DESIGN_SIZE_MAX;
      shapes.push({
        id: /^[A-Za-z0-9_-]{1,40}$/.test(String(raw?.id ?? "")) ? String(raw.id) : `s${i + 1}`, type,
        x: num(raw?.x, -lim, lim, 0), y: num(raw?.y, -lim, lim, 0), w: num(raw?.w, -lim, lim, 100), h: num(raw?.h, -lim, lim, 100),
        fill, stroke, strokeWidth: num(raw?.strokeWidth, 0, 100, 0), rotation: num(raw?.rotation, -360, 360, 0),
        text: type === "text" ? text : "", fontSize: num(raw?.fontSize, 6, 400, 32), bold: raw?.bold === true,
      });
    }
    return { ok: true, content: { width, height, background: o.background, shapes } };
  }
  return { ok: false, error: "Unknown kind of file." };
}

/** All the words in a file, for the content filter and for search. */
export function textOf(kind: FileKind, content: unknown): string {
  const o = content as Record<string, unknown>;
  if (kind === "doc") return String(o?.markdown ?? "");
  if (kind === "sheet") return ((o?.cells as string[][]) ?? []).flat().filter((c) => c && !c.startsWith("=")).join(" ");
  if (kind === "slides") return ((o?.slides as Slide[]) ?? []).map((s) => [s.title, ...s.points].join(" ")).join(" ");
  if (kind === "code") return [o?.html, o?.css, o?.js].map((x) => String(x ?? "")).join(" ");
  if (kind === "design") return ((o?.shapes as Shape[]) ?? []).map((x) => x.text).filter(Boolean).join(" ");
  return "";
}

export type Role = "owner" | "edit" | "view" | null;
/** What one person may do with a file: the owner and edit shares edit, view shares read. Trashed files are the owner's only. */
export function roleFor(o: { ownerId: string; userId: string; trashed: boolean; shares: { userId: string | null; streamId: string | null; role: "view" | "edit" }[]; myStreamId: string | null }): Role {
  if (o.ownerId === o.userId) return "owner";
  if (o.trashed) return null;
  const mine = o.shares.filter((s) => s.userId === o.userId || (s.streamId && s.streamId === o.myStreamId));
  return mine.some((s) => s.role === "edit") ? "edit" : mine.length ? "view" : null;
}

/** Two people editing at once: a save based on an older version is refused rather than silently overwriting. */
export const staleSave = (baseVersion: number, current: number) => baseVersion !== current;

/* Safe Markdown for documents: everything is escaped first, then a small set of marks is turned into HTML (office/markdown.ts).
   Only http(s) and mailto links; no raw HTML, images or scripts. */
export function markdownToHtml(md: string): string {
  const out: string[] = [];
  for (const b of parseMarkdown(md)) {
    if (b.t === "h") out.push(`<h${b.level + 1}>${inlineHtml(b.text)}</h${b.level + 1}>`);
    else if (b.t === "p") out.push(`<p>${b.lines.map(inlineHtml).join("<br>")}</p>`);
    else if (b.t === "hr") out.push("<hr>");
    else if (b.t === "list") out.push(b.ordered ? (b.start === 1 ? "<ol>" : `<ol start="${b.start}">`) : "<ul>", ...b.items.map((x) => `<li>${inlineHtml(x)}</li>`), b.ordered ? "</ol>" : "</ul>");
    else {
      const row = (r: string[], tag: "th" | "td") => `<tr>${r.map((c) => `<${tag}>${cellLines(c).map(inlineHtml).join("<br>")}</${tag}>`).join("")}</tr>`;
      out.push(`<table class="doc-table"><thead>${row(b.rows[0], "th")}</thead><tbody>${b.rows.slice(1).map((r) => row(r, "td")).join("")}</tbody></table>`);
    }
  }
  return out.join("\n");
}
