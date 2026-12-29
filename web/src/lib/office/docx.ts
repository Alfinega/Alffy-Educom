/* Word files to and from EDUCOM's documents (C-EDU-130). Reading keeps headings, bold, italic, links, lists and tables,
   and says what it left out; writing makes a real .docx with Word's own heading, list and table styles. Pure. */
import { CORE_TYPE, OfficeFileError, REL, ROOT_RELS, XML_HEAD, attr, buildPackage, coreXml, els, escapeXml, isRtl, kid, kidsOf, mainPart, openPackage, parseXml, relId, relsOf, relsXml, textIn, typesXml, walk, type El, type RelOut } from "./package";
import { cellLines, escapeInline, escapeStart, inlineRuns, parseMarkdown, type Run } from "./markdown";
import type { Note } from "./notes";

/* ---------- Reading ---------- */

const on = (e: El | undefined) => !!e && !["0", "false", "off", "none"].includes(attr(e, "val") ?? "1");

type Style = { name: string; basedOn?: string; outline?: number };
type Level = { fmt: string; text: string; start: number };
type Piece = { text: string; bold: boolean; italic: boolean; link?: string };

const ROMAN: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
function numberAs(n: number, fmt: string): string {
  if (/roman/i.test(fmt)) { let s = "", v = Math.min(n, 3999); for (const [k, r] of ROMAN) while (v >= k) { s += r; v -= k; } return fmt === "upperRoman" ? s.toUpperCase() : s; }
  if (/letter/i.test(fmt)) { const s = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1); return fmt === "upperLetter" ? s.toUpperCase() : s; }
  return String(n);
}

export function readDocx(bytes: Uint8Array): { markdown: string; notes: Note[] } {
  const pkg = openPackage(bytes), main = mainPart(pkg, "word/document.xml"), rels = relsOf(pkg, main);
  const doc = parseXml(pkg.text(main)!);
  if (doc.name !== "document") throw new OfficeFileError("damaged");
  const byType = (type: string) => [...rels.values()].find((r) => r.type === type && !r.external)?.target;
  const part = (type: string) => { const p = byType(type), x = p && pkg.text(p); return x ? parseXml(x) : null; };

  const styles = new Map<string, Style>();
  for (const st of kidsOf(part("styles"), "style")) {
    const o = attr(kid(kid(st, "pPr"), "outlineLvl"), "val");
    styles.set(attr(st, "styleId") ?? "", { name: (attr(kid(st, "name"), "val") ?? "").toLowerCase(), basedOn: attr(kid(st, "basedOn"), "val"), outline: o == null ? undefined : Number(o) });
  }
  const headingOf = (id: string | undefined): number | null => {
    for (let hop = 0; id && hop < 10; hop++) {
      const st = styles.get(id), name = st?.name ?? id.toLowerCase();
      if (name === "title") return 1;
      const m = /^heading\s*([1-9])$/.exec(name);
      if (m) return Number(m[1]);
      if (st?.outline != null && st.outline < 9) return st.outline + 1;
      id = st?.basedOn;
    }
    return null;
  };

  const numbering = part("numbering"), abstracts = new Map<string, Map<number, Level>>(), nums = new Map<string, Map<number, Level>>();
  const levelsIn = (e: El) => new Map(kidsOf(e, "lvl").map((l) => [Number(attr(l, "ilvl") ?? 0), { fmt: attr(kid(l, "numFmt"), "val") ?? "decimal", text: attr(kid(l, "lvlText"), "val") ?? "%1.", start: Number(attr(kid(l, "start"), "val") ?? 1) }]));
  for (const a of kidsOf(numbering, "abstractNum")) abstracts.set(attr(a, "abstractNumId") ?? "", levelsIn(a));
  for (const n of kidsOf(numbering, "num")) {
    const lv = new Map(abstracts.get(attr(kid(n, "abstractNumId"), "val") ?? "") ?? []);
    for (const o of kidsOf(n, "lvlOverride")) {
      const i = Number(attr(o, "ilvl") ?? 0), whole = levelsIn(o).get(i), start = attr(kid(o, "startOverride"), "val");
      const base = whole ?? lv.get(i);
      if (base) lv.set(i, { ...base, ...(start ? { start: Number(start) } : {}) });
    }
    nums.set(attr(n, "numId") ?? "", lv);
  }
  const counters = new Map<string, number[]>();

  let pictures = 0, equations = 0, footnotes = 0;
  const pieces = (p: El): { runs: Piece[]; boxes: El[] } => {
    const runs: Piece[] = [], boxes: El[] = [];
    const add = (text: string, f: { bold: boolean; italic: boolean }, link?: string) => {
      const last = runs[runs.length - 1];
      if (last && last.bold === f.bold && last.italic === f.italic && last.link === link) last.text += text; else runs.push({ text, ...f, link });
    };
    const go = (e: El, link?: string) => {
      for (const k of els(e)) {
        if (k.name === "r") {
          const pr = kid(k, "rPr"), st = (styles.get(attr(kid(pr, "rStyle"), "val") ?? "")?.name ?? "");
          const f = { bold: on(kid(pr, "b")) || st === "strong", italic: on(kid(pr, "i")) || st === "emphasis" };
          if (on(kid(pr, "vanish"))) continue;
          for (const c of els(k)) {
            if (c.name === "t") add(textIn(c), f, link);
            else if (c.name === "tab" || c.name === "ptab") add(" ", f, link);
            else if (c.name === "br" || c.name === "cr") { if (!attr(c, "type") || attr(c, "type") === "textWrapping") add("\n", f, link); }
            else if (c.name === "noBreakHyphen") add("-", f, link);
            else if (c.name === "footnoteReference" || c.name === "endnoteReference") footnotes++;
            else drawing(c);
          }
        } else if (k.name === "hyperlink") {
          const to = rels.get(relId(k) ?? "");
          go(k, to?.external && /^(https?:\/\/|mailto:)[^\s)]+$/.test(to.target) ? to.target : link);
        } else if (k.name === "oMath" || k.name === "oMathPara") { equations++; add(textIn(k), { bold: false, italic: false }, link); }
        else if (["ins", "smartTag", "sdt", "sdtContent", "fldSimple", "moveTo", "bdo", "dir"].includes(k.name)) go(k, link);
        else if (k.name === "AlternateContent") drawing(k);
      }
    };
    // Pictures are counted; the words in text boxes are kept. Of two versions of the same box, only the first is read.
    const drawing = (e: El) => {
      if (e.name === "AlternateContent") { const c = kid(e, "Choice") ?? kid(e, "Fallback"); if (c) for (const k of els(c)) drawing(k); return; }
      if (!["drawing", "pict", "object"].includes(e.name)) return;
      const box = [...walk(e)].filter((x) => x.name === "txbxContent");
      if (box.length) boxes.push(...box);
      else if ([...walk(e)].some((x) => x.name === "blip" || x.name === "imagedata" || x.name === "chart")) pictures++;
    };
    go(p);
    return { runs, boxes };
  };

  const mark = (runs: Piece[], plainText = false) => runs.map((r) => r.text.split("\n").map((seg) => {
    const [, lead, body, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(seg)!;
    if (!body) return seg;
    let t = escapeInline(body);
    if (!plainText) { if (r.italic) t = `*${t}*`; if (r.bold) t = `**${t}**`; }
    if (r.link) t = `[${t.replace(/\]/g, "\\]")}](${r.link})`;
    return lead + t + tail;
  }).join("\n")).join("");

  const out: string[] = [];
  let last = ""; // the kind of list the last line belonged to, so a numbered list and the bullets after it stay apart
  const push = (text: string, item = "") => { if (out.length && !(item && last && (item === last || item === "sub" || last === "sub"))) out.push(""); out.push(text); last = item; };

  const label = (pPr: El | undefined): { ordered: boolean; n: number; text: string; depth: number } | null => {
    let np = kid(pPr, "numPr");
    if (!np) { // a list set by the paragraph's style
      const id = attr(kid(pPr, "pStyle"), "val"), st = id ? kidsOf(part("styles"), "style").find((x) => attr(x, "styleId") === id) : undefined;
      np = kid(kid(st, "pPr"), "numPr");
    }
    const id = attr(kid(np, "numId"), "val");
    if (!np || !id || id === "0") return null;
    const depth = Number(attr(kid(np, "ilvl"), "val") ?? 0), lv = nums.get(id), l = lv?.get(depth);
    if (!l || l.fmt === "none") return l ? null : { ordered: false, n: 1, text: "", depth };
    if (l.fmt === "bullet") return { ordered: false, n: 1, text: "", depth };
    const c = counters.get(id) ?? [];
    for (let i = 0; i <= depth; i++) c[i] ??= (lv!.get(i)?.start ?? 1) - 1;
    c[depth]++; c.length = depth + 1;
    counters.set(id, c);
    const text = l.text.replace(/%(\d)/g, (_m, d: string) => numberAs(c[Number(d) - 1] ?? 1, lv!.get(Number(d) - 1)?.fmt ?? "decimal"));
    return { ordered: true, n: c[depth], text, depth };
  };

  const paragraph = (p: El) => {
    const pPr = kid(p, "pPr"), { runs, boxes } = pieces(p);
    const text = runs.map((r) => r.text).join("");
    const lvl = attr(kid(pPr, "outlineLvl"), "val"), h = headingOf(attr(kid(pPr, "pStyle"), "val")) ?? (lvl != null && Number(lvl) < 9 ? Number(lvl) + 1 : null);
    const li = label(pPr);
    if (text.trim()) {
      if (h) push(`${"#".repeat(Math.min(h, 3))} ${li?.ordered ? `${li.text} ` : ""}${mark(runs, true).replace(/\n/g, " ").trim()}`);
      else if (li) {
        const body = mark(runs).replace(/\n/g, " ").trim();
        if (li.ordered && li.depth === 0 && /^\d+[.)]$/.test(li.text)) push(`${li.n}. ${body}`, "ol");
        else push(`${"  ".repeat(li.depth)}- ${li.ordered ? `${escapeInline(li.text)} ` : ""}${body}`, li.depth ? "sub" : "ul");
      } else push(mark(runs).split("\n").map((x) => escapeStart(x.trim())).filter(Boolean).join("\n"));
    }
    for (const b of boxes) body(b);
  };

  let nested = 0;
  const cellText = (tc: El, head = false): string => {
    const lines: string[] = [];
    const go = (e: El) => {
      for (const k of els(e)) {
        if (k.name === "p") { const li = label(kid(k, "pPr")), { runs, boxes } = pieces(k), t = mark(head ? runs.map((r) => ({ ...r, bold: false })) : runs).trim(); if (t) lines.push(...`${li ? (li.ordered ? `${li.text} ` : "• ") : ""}${t}`.split("\n")); boxes.forEach(go); }
        else if (k.name === "tbl") { nested++; for (const tr of kidsOf(k, "tr")) { const r = kidsOf(tr, "tc").map((x) => cellText(x)).filter(Boolean).join(" · "); if (r) lines.push(r); } }
        else if (["sdt", "sdtContent", "ins", "customXml"].includes(k.name)) go(k);
      }
    };
    go(tc);
    return lines.map((x) => x.trim()).filter(Boolean).join("<br>");
  };
  const inWrap = (e: El, name: string): El[] => els(e).flatMap((k) => (k.name === name ? [k] : ["sdt", "sdtContent", "ins", "customXml"].includes(k.name) ? inWrap(k, name) : []));
  // The first row shows as headings, which are bold already.
  const table = (tbl: El) => {
    const rows = inWrap(tbl, "tr").map((tr, i) => inWrap(tr, "tc").flatMap((tc) => {
      const span = Math.min(20, Math.max(1, Number(attr(kid(kid(tc, "tcPr"), "gridSpan"), "val") ?? 1)));
      return [cellText(tc, i === 0).replace(/(?<!\\)\|/g, "\\|"), ...Array<string>(span - 1).fill("")];
    })).filter((r) => r.some(Boolean));
    if (!rows.length) return;
    const w = Math.max(...rows.map((r) => r.length)), line = (r: string[]) => `| ${[...r, ...Array(w - r.length).fill("")].join(" | ")} |`;
    push([line(rows[0]), `|${" --- |".repeat(w)}`, ...rows.slice(1).map(line)].join("\n"));
  };
  const body = (e: El) => {
    for (const k of els(e)) {
      if (k.name === "p") paragraph(k);
      else if (k.name === "tbl") table(k);
      else if (["sdt", "sdtContent", "ins", "customXml", "moveTo"].includes(k.name)) body(k);
    }
  };
  body(kid(doc, "body") ?? doc);

  const notes: Note[] = [];
  if (pictures) notes.push({ code: "pictures", n: [pictures] });
  if (equations) notes.push({ code: "equations", n: [equations] });
  if (footnotes) notes.push({ code: "footnotes", n: [footnotes] });
  if (nested) notes.push({ code: "nested_tables", n: [nested] });
  if ([...rels.values()].some((r) => (r.type === "header" || r.type === "footer") && !r.external && /\p{L}/u.test(textIn(safe(() => parseXml(pkg.text(r.target) ?? "<x/>")))))) notes.push({ code: "headers", n: [] });
  return { markdown: out.join("\n"), notes };
}
const safe = <T,>(f: () => T): T | null => { try { return f(); } catch { return null; } };

/* ---------- Writing ---------- */

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

export function writeDocx(title: string, markdown: string): Uint8Array {
  const rels: RelOut[] = [{ id: "rIdS", type: "styles", target: "styles.xml" }, { id: "rIdN", type: "numbering", target: "numbering.xml" }];
  const links = new Map<string, string>();
  const linkId = (url: string) => { let id = links.get(url); if (!id) { id = `rIdL${links.size + 1}`; links.set(url, id); rels.push({ id, type: "hyperlink", target: url, external: true }); } return id; };
  const run = (r: Run, rtl: boolean, bold: boolean) => {
    const pr = `${r.link ? '<w:rStyle w:val="Hyperlink"/>' : ""}${r.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : ""}${r.bold || bold ? "<w:b/><w:bCs/>" : ""}${r.italic ? "<w:i/><w:iCs/>" : ""}${rtl ? "<w:rtl/>" : ""}`;
    const x = `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(r.text)}</w:t></w:r>`;
    return r.link ? `<w:hyperlink r:id="${linkId(r.link)}">${x}</w:hyperlink>` : x;
  };
  const para = (lines: string[], pPr = "", o: { bold?: boolean; tight?: boolean } = {}) => {
    const rtl = isRtl(lines.join(" "));
    // Word wants the paragraph settings in a fixed order: style, list, direction, then spacing.
    const pr = `${pPr}${rtl ? "<w:bidi/>" : ""}${o.tight ? '<w:spacing w:after="40"/>' : ""}`;
    return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ""}${lines.map((l, i) => `${i ? "<w:r><w:br/></w:r>" : ""}${inlineRuns(l).map((r) => run(r, rtl, !!o.bold)).join("")}`).join("")}</w:p>`;
  };
  const starts: number[] = []; // one numbered list each, so every list starts at its own number
  const body: string[] = [];
  for (const b of parseMarkdown(markdown)) {
    if (b.t === "h") body.push(para([b.text], `<w:pStyle w:val="Heading${b.level}"/>`));
    else if (b.t === "p") body.push(para(b.lines));
    else if (b.t === "hr") body.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="A8A29E"/></w:pBdr></w:pPr></w:p>');
    else if (b.t === "list") {
      const id = b.ordered ? starts.push(b.start) + 1 : 1;
      for (const x of b.items) body.push(para([x], `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`));
    } else {
      const w = b.rows[0].length, each = Math.floor(9026 / Math.max(1, w));
      const row = (r: string[], head: boolean) => `<w:tr>${head ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${r.map((c) => `<w:tc><w:tcPr><w:tcW w:w="${each}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : ""}</w:tcPr>${para(cellLines(c), "", { bold: head, tight: true })}</w:tc>`).join("")}</w:tr>`;
      body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/>${isRtl(b.rows[0].join(" ")) ? "<w:bidiVisual/>" : ""}</w:tblPr><w:tblGrid>${`<w:gridCol w:w="${each}"/>`.repeat(w)}</w:tblGrid>${b.rows.map((r, i) => row(r, i === 0)).join("")}</w:tbl>`, "<w:p/>");
    }
  }
  if (!body.length) body.push("<w:p/>");
  const heading = (n: number, size: number) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${360 - n * 60}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  const lvl = (fmt: string, text: string, font = "") => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>${font}</w:lvl>`;
  return buildPackage({
    "[Content_Types].xml": typesXml([["word/document.xml", "officedocument.wordprocessingml.document.main"], ["word/styles.xml", "officedocument.wordprocessingml.styles"], ["word/numbering.xml", "officedocument.wordprocessingml.numbering"], CORE_TYPE]),
    "_rels/.rels": ROOT_RELS("word/document.xml"),
    "docProps/core.xml": coreXml(title),
    "word/document.xml": `${XML_HEAD}<w:document xmlns:w="${W}" xmlns:r="${REL}"><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    "word/_rels/document.xml.rels": relsXml(rels),
    "word/styles.xml": `${XML_HEAD}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading(1, 36)}${heading(2, 28)}${heading(3, 24)}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720"/></w:pPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((x) => `<w:${x} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join("")}</w:tblBorders></w:tblPr></w:style></w:styles>`,
    "word/numbering.xml": `${XML_HEAD}<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${lvl("bullet", "•")}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${lvl("decimal", "%1.")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${starts.map((n, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${n}"/></w:lvlOverride></w:num>`).join("")}</w:numbering>`,
  });
}
