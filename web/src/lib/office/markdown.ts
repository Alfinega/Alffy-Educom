/* The Markdown-style text of Office documents, read once into blocks (C-EDU-130). The page preview (workspace-rules.ts)
   and the Word writer (docx.ts) both use this, so a document looks the same in EDUCOM and in Word. Pure. */

export type Block =
  | { t: "h"; level: number; text: string }
  | { t: "p"; lines: string[] }
  | { t: "list"; ordered: boolean; start: number; items: string[] }
  | { t: "table"; rows: string[][] }
  | { t: "hr" };

const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const cellsOf = (line: string) => line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());

export function parseMarkdown(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let list: Extract<Block, { t: "list" }> | null = null, para: string[] = [];
  const flushPara = () => { if (para.length) { out.push({ t: "p", lines: para }); para = []; } };
  const closeList = () => { list = null; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith("|") && TABLE_RULE.test(lines[i + 1] ?? "") && (lines[i + 1] ?? "").includes("|")) {
      flushPara(); closeList();
      const rows = [cellsOf(line)];
      i++;
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith("|")) rows.push(cellsOf(lines[++i]));
      const width = Math.max(...rows.map((r) => r.length));
      out.push({ t: "table", rows: rows.map((r) => [...r, ...Array(width - r.length).fill("")]) });
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line), ul = /^\s*[-*]\s+(.*)$/.exec(line), ol = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (h) { flushPara(); closeList(); out.push({ t: "h", level: h[1].length, text: h[2] }); }
    else if (ul || ol) {
      flushPara();
      if (!list || list.ordered !== !ul) { list = { t: "list", ordered: !ul, start: ol ? Number(ol[1].slice(0, 6)) : 1, items: [] }; out.push(list); }
      list.items.push(ul ? ul[1] : ol![2]);
    }
    else if (!line.trim()) { flushPara(); closeList(); }
    else if (/^---+$/.test(line.trim())) { flushPara(); closeList(); out.push({ t: "hr" }); }
    else { closeList(); para.push(line); }
  }
  flushPara();
  return out;
}

/* A backslash before a mark keeps the mark as written (\*, \#, 1\.). Kept marks are parked in Unicode's private-use area
   while the line is formatted, so no rule can see them. */
const KEEP = "\\*[]|#`-.)";
const PARK = 0xe000;
const park = (s: string) => s.replace(/[\uE000-\uE00F]/g, "").replace(/\\([\\*[\]|#`\-.)])/g, (_m, c: string) => String.fromCharCode(PARK + KEEP.indexOf(c)));
const unpark = (s: string) => s.replace(/[\uE000-\uE00F]/g, (c) => KEEP[c.charCodeAt(0) - PARK] ?? "");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** One line as safe HTML: everything is escaped first; only http(s) and mailto links. */
export function inlineHtml(s: string): string {
  let t = esc(park(s));
  t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  t = t.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (_m, text: string, url: string) => `<a href="${url}" rel="noopener noreferrer nofollow" target="_blank">${text}</a>`);
  return unpark(t);
}

export type Run = { text: string; bold: boolean; italic: boolean; code: boolean; link?: string };
const plain = (s: string) => s.replace(/&(lt|gt|quot|#39|amp);/g, (_m, e: string) => ({ lt: "<", gt: ">", quot: '"', "#39": "'", amp: "&" })[e]!);
/** One line as formatted runs, read back from inlineHtml so the preview and the Word file can't disagree. */
export function inlineRuns(s: string): Run[] {
  const out: Run[] = [];
  let bold = 0, italic = 0, code = 0, link: string | undefined;
  for (const m of inlineHtml(s).matchAll(/<(\/?)(strong|em|code|a)(?: href="([^"]*)"[^>]*)?>|([^<]+)/g)) {
    if (m[4] != null) { out.push({ text: plain(m[4]), bold: bold > 0, italic: italic > 0, code: code > 0, ...(link ? { link } : {}) }); continue; }
    const d = m[1] ? -1 : 1;
    if (m[2] === "strong") bold += d; else if (m[2] === "em") italic += d; else if (m[2] === "code") code += d; else link = m[1] ? undefined : plain(m[3] ?? "");
  }
  return out;
}

/** A line break inside a table cell is written <br>. */
export const cellLines = (c: string) => c.split(/<br\s*\/?>/i).map((x) => x.trim());

/** Text from elsewhere (a Word file) written so its own stars and brackets stay as they are. */
export const escapeInline = (s: string) => s.replace(/\\(?=[\\*[\]|#`\-.)])/g, "\\\\").replace(/[*`]/g, "\\$&").replace(/\[(?=[^\]]*\]\()/g, "\\[");
/** The same for the start of a line that isn't a heading, list or table. */
export const escapeStart = (line: string) => line.replace(/^(\s*)(#{1,3}\s|[-*]\s|\||---+\s*$)/, "$1\\$2").replace(/^(\s*\d+)([.)]\s)/, "$1\\$2");
