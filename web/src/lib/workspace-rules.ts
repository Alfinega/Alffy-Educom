/* Office suite (C-EDU-084): documents, spreadsheets and slide decks kept as JSON. Pure rules; no database here. */

export const FILE_KINDS = ["doc", "sheet", "slides"] as const;
export type FileKind = (typeof FILE_KINDS)[number] | "code" | "design";
export const KIND_LABEL: Record<string, string> = { doc: "Document", sheet: "Spreadsheet", slides: "Slides", code: "Code", design: "Design" };

export const DOC_MAX = 200_000;
export const SHEET_ROWS = 200, SHEET_COLS = 26, CELL_MAX = 1000;
export const SLIDES_MAX = 60, SLIDE_TITLE_MAX = 200, SLIDE_POINTS = 12, POINT_MAX = 300;
export const VERSIONS_KEPT = 20;

export type DocContent = { markdown: string };
export type SheetContent = { cells: string[][] };
export type Slide = { title: string; points: string[]; layout: "title" | "points" };
export type SlidesContent = { slides: Slide[] };

export function emptyContent(kind: FileKind): unknown {
  if (kind === "doc") return { markdown: "" };
  if (kind === "sheet") return { cells: Array.from({ length: 20 }, () => Array.from({ length: 8 }, () => "")) };
  if (kind === "slides") return { slides: [{ title: "Title", points: [], layout: "title" }] };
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
  return { ok: false, error: "Unknown kind of file." };
}

/** All the words in a file, for the content filter and for search. */
export function textOf(kind: FileKind, content: unknown): string {
  const o = content as Record<string, unknown>;
  if (kind === "doc") return String(o?.markdown ?? "");
  if (kind === "sheet") return ((o?.cells as string[][]) ?? []).flat().filter((c) => c && !c.startsWith("=")).join(" ");
  if (kind === "slides") return ((o?.slides as Slide[]) ?? []).map((s) => [s.title, ...s.points].join(" ")).join(" ");
  if (kind === "code") return String((o as { html?: string; css?: string; js?: string })?.html ?? "") + " " + String(o?.js ?? "");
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

/* Safe Markdown for documents: everything is escaped first, then a small set of marks is turned into HTML.
   Only http(s) and mailto links; no raw HTML, images or scripts. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
function inline(s: string) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  t = t.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (_m, text: string, url: string) => `<a href="${url}" rel="noopener noreferrer nofollow" target="_blank">${text}</a>`);
  return t;
}
export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let list: "ul" | "ol" | null = null, para: string[] = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join("<br>")}</p>`); para = []; } };
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of lines) {
    const h = /^(#{1,3})\s+(.*)$/.exec(line), ul = /^\s*[-*]\s+(.*)$/.exec(line), ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (h) { flushPara(); closeList(); out.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`); }
    else if (ul || ol) { flushPara(); const want = ul ? "ul" : "ol"; if (list !== want) { closeList(); out.push(`<${want}>`); list = want; } out.push(`<li>${inline((ul ?? ol)![1])}</li>`); }
    else if (!line.trim()) { flushPara(); closeList(); }
    else if (/^---+$/.test(line.trim())) { flushPara(); closeList(); out.push("<hr>"); }
    else { closeList(); para.push(line); }
  }
  flushPara(); closeList();
  return out.join("\n");
}
