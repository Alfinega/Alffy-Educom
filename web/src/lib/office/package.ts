/* Opening and building Office files (C-EDU-130): the zip around a .docx, .xlsx or .pptx and the XML inside it.
   Pure, and small enough to run in the browser, so a person's own file is read on their device and never uploaded.
   Files come from strangers, so sizes are capped before anything is unpacked and XML entities are never expanded. */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/** Something about the file the person can act on. `code` picks the translated line in text.ts; `n` fills its %s. */
export class OfficeFileError extends Error {
  constructor(public code: string, public n: (string | number)[] = []) { super(code); }
}

export const OPEN_MAX_BYTES = 10 * 1024 * 1024;
const PART_MAX = 40 * 1024 * 1024, TOTAL_MAX = 80 * 1024 * 1024, PARTS_MAX = 5000;

export type Parts = { has(p: string): boolean; text(p: string): string | null; names: string[] };

export function openPackage(bytes: Uint8Array): Parts {
  if (bytes.length > OPEN_MAX_BYTES) throw new OfficeFileError("too_big", [OPEN_MAX_BYTES / 1024 / 1024]);
  // D0 CF 11 E0: the older .doc/.xls/.ppt format, which is also how Office wraps a file locked with a password.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new OfficeFileError("old_or_locked");
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new OfficeFileError("damaged");
  let total = 0, count = 0;
  const names: string[] = [];
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (++count > PARTS_MAX) throw new OfficeFileError("too_big_inside");
        names.push(f.name);
        if (!/\.(xml|rels)$/i.test(f.name)) return false;
        total += f.originalSize;
        if (f.originalSize > PART_MAX || total > TOTAL_MAX) throw new OfficeFileError("too_big_inside");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof OfficeFileError) throw e;
    throw new OfficeFileError("damaged");
  }
  const norm = new Map(Object.entries(files).map(([k, v]) => [k.replace(/^\//, "").toLowerCase(), v]));
  const get = (p: string) => norm.get(p.replace(/^\//, "").toLowerCase());
  return { names, has: (p) => !!get(p), text: (p) => { const b = get(p); return b ? decode(b) : null; } };
}
const decode = (b: Uint8Array) => (b[0] === 0xff && b[1] === 0xfe ? new TextDecoder("utf-16le").decode(b) : b[0] === 0xfe && b[1] === 0xff ? new TextDecoder("utf-16be").decode(b) : strFromU8(b)).replace(/^\uFEFF/, "");

export function buildPackage(files: Record<string, string>): Uint8Array {
  // A fixed date keeps the same content giving the same bytes.
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6, mtime: new Date("2026-01-01T00:00:00Z") });
}

/* ---------- XML ---------- */

/** An element: its name without the prefix, its attributes by full name, and its children (text as strings). */
export type El = { name: string; attrs: Record<string, string>; kids: (El | string)[] };
const DEPTH_MAX = 400;

const NAMED: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
export const unescapeXml = (s: string) => (s.includes("&") ? s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]+);/g, (m, e: string) => {
  if (e[0] !== "#") return NAMED[e] ?? m;
  const n = e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
}) : s);
/** Text safe inside XML: characters XML 1.0 doesn't allow are dropped, so Office never calls the file damaged. */
export const escapeXml = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function parseXml(src: string): El {
  if (/<!DOCTYPE/i.test(src.slice(0, 2000))) throw new OfficeFileError("damaged");
  const root: El = { name: "", attrs: {}, kids: [] };
  const stack: El[] = [root];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) break;
    if (lt > i) stack[stack.length - 1].kids.push(unescapeXml(src.slice(i, lt)));
    if (src.startsWith("<!--", lt)) { const e = src.indexOf("-->", lt + 4); if (e < 0) throw new OfficeFileError("damaged"); i = e + 3; continue; }
    if (src.startsWith("<![CDATA[", lt)) { const e = src.indexOf("]]>", lt + 9); if (e < 0) throw new OfficeFileError("damaged"); stack[stack.length - 1].kids.push(src.slice(lt + 9, e)); i = e + 3; continue; }
    if (src[lt + 1] === "?" || src[lt + 1] === "!") { const e = src.indexOf(">", lt); if (e < 0) throw new OfficeFileError("damaged"); i = e + 1; continue; }
    // Find the end of the tag, stepping over quoted values that may hold ">".
    let gt = lt + 1, q = "";
    for (; gt < src.length; gt++) { const c = src[gt]; if (q) { if (c === q) q = ""; } else if (c === '"' || c === "'") q = c; else if (c === ">") break; }
    if (gt >= src.length) throw new OfficeFileError("damaged");
    if (src[lt + 1] === "/") {
      if (stack.length < 2) throw new OfficeFileError("damaged");
      stack.pop(); i = gt + 1; continue;
    }
    const selfClose = src[gt - 1] === "/";
    const body = src.slice(lt + 1, selfClose ? gt - 1 : gt);
    const nm = /^[^\s/>]+/.exec(body)?.[0] ?? "";
    const attrs: Record<string, string> = {};
    for (const m of body.slice(nm.length).matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[m[1]] = unescapeXml(m[2] ?? m[3] ?? "");
    const el: El = { name: nm.slice(nm.indexOf(":") + 1), attrs, kids: [] };
    stack[stack.length - 1].kids.push(el);
    if (!selfClose) { stack.push(el); if (stack.length > DEPTH_MAX) throw new OfficeFileError("damaged"); }
    i = gt + 1;
  }
  if (stack.length !== 1) throw new OfficeFileError("damaged");
  const top = root.kids.find((k): k is El => typeof k !== "string");
  if (!top) throw new OfficeFileError("damaged");
  return top;
}

export const els = (e: El | undefined | null): El[] => (e ? e.kids.filter((k): k is El => typeof k !== "string") : []);
export const kid = (e: El | undefined | null, name: string): El | undefined => els(e).find((k) => k.name === name);
export const kidsOf = (e: El | undefined | null, name: string): El[] => els(e).filter((k) => k.name === name);
/** An attribute by its name without the prefix (w:val, val). */
export const attr = (e: El | undefined | null, name: string): string | undefined => {
  if (!e) return undefined;
  if (name in e.attrs) return e.attrs[name];
  for (const k in e.attrs) if (k.endsWith(`:${name}`)) return e.attrs[k];
  return undefined;
};
/** The relationship id: always prefixed (r:id), so a plain id attribute isn't mistaken for it. */
export const relId = (e: El | undefined | null): string | undefined => { for (const k in e?.attrs ?? {}) if (/^[^:]+:(id|embed|link)$/.test(k)) return e!.attrs[k]; return undefined; };
export const textIn = (e: El | undefined | null): string => (e ? e.kids.map((k) => (typeof k === "string" ? k : textIn(k))).join("") : "");
export function* walk(e: El | undefined | null): Generator<El> { for (const k of els(e)) { yield k; yield* walk(k); } }

/** A part's relationships: id to { target path inside the package, or a web address }. */
export function relsOf(pkg: Parts, part: string): Map<string, { target: string; external: boolean; type: string }> {
  const cut = part.lastIndexOf("/"), dir = part.slice(0, cut + 1);
  const src = pkg.text(`${dir}_rels/${part.slice(cut + 1)}.rels`);
  const out = new Map<string, { target: string; external: boolean; type: string }>();
  if (!src) return out;
  for (const r of kidsOf(parseXml(src), "Relationship")) {
    const external = r.attrs.TargetMode === "External", t = r.attrs.Target ?? "";
    out.set(r.attrs.Id ?? "", { target: external ? t : resolvePath(dir, t), external, type: (r.attrs.Type ?? "").split("/").pop() ?? "" });
  }
  return out;
}
function resolvePath(dir: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const out = dir.split("/").filter(Boolean);
  for (const p of target.split("/")) { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); }
  return out.join("/");
}
/** The package's main part (word/document.xml and so on), found the way Office finds it. */
export function mainPart(pkg: Parts, fallback: string): string {
  for (const r of relsOf(pkg, "").values()) if (r.type === "officeDocument" && pkg.has(r.target)) return r.target;
  if (pkg.has(fallback)) return fallback;
  throw new OfficeFileError("damaged");
}

/* ---------- Shared pieces for writing ---------- */

export const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export type RelOut = { id: string; type: string; target: string; external?: boolean };
export const relsXml = (rels: RelOut[]) => `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.map((r) =>
  `<Relationship Id="${r.id}" Type="${r.type.startsWith("http") ? r.type : `${REL}/${r.type}`}" Target="${escapeXml(r.target)}"${r.external ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`;
export const typesXml = (parts: [string, string][]) => `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${parts.map(([p, t]) =>
  `<Override PartName="/${p}" ContentType="application/vnd.openxmlformats-${t}+xml"/>`).join("")}</Types>`;
export const coreXml = (title: string) => `${XML_HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escapeXml(title)}</dc:title><dc:creator>EDUCOM</dc:creator></cp:coreProperties>`;
export const ROOT_RELS = (main: string) => relsXml([{ id: "rId1", type: "officeDocument", target: main }, { id: "rId2", type: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", target: "docProps/core.xml" }]);
export const CORE_TYPE: [string, string] = ["docProps/core.xml", "package.core-properties"];
/** Whether a line reads right to left, from its first strong letter. */
export const isRtl = (s: string) => /^[^\p{L}]*[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/u.test(s);
