/* PowerPoint decks to and from EDUCOM's slides (C-EDU-130): a title and points per slide. Long slides are split rather than
   cut, and what can't come in (pictures, speaker notes) is counted so the person is told. Pure. */
import { CORE_TYPE, OfficeFileError, REL, ROOT_RELS, XML_HEAD, attr, buildPackage, coreXml, els, escapeXml, isRtl, kid, kidsOf, mainPart, openPackage, parseXml, relId, relsOf, relsXml, textIn, typesXml, walk, type El } from "./package";
import type { Note } from "./notes";

export type PptSlide = { title: string; points: string[]; layout: "title" | "points" };
export type SlideLimits = { slides: number; title: number; points: number; point: number };

const lineOf = (p: El): string => els(p).map((k) => (k.name === "r" || k.name === "fld" ? textIn(kid(k, "t")) : k.name === "br" ? " " : "")).join("").replace(/\s+/g, " ").trim();

/** Cuts long text at a space near the limit. */
export function splitText(s: string, max: number): string[] {
  const out: string[] = [];
  while (s.length > max) { const cut = s.lastIndexOf(" ", max), at = cut > max / 2 ? cut : max; out.push(s.slice(0, at).trim()); s = s.slice(at).trim(); }
  if (s) out.push(s);
  return out;
}

export function readPptx(bytes: Uint8Array, limits: SlideLimits): { slides: PptSlide[]; notes: Note[] } {
  const pkg = openPackage(bytes), main = mainPart(pkg, "ppt/presentation.xml"), rels = relsOf(pkg, main), pres = parseXml(pkg.text(main)!);
  if (pres.name !== "presentation") throw new OfficeFileError("damaged");
  const slides: PptSlide[] = [];
  let pictures = 0, noted = 0, extra = 0, count = 0;
  for (const ref of kidsOf(kid(pres, "sldIdLst"), "sldId")) {
    const part = rels.get(relId(ref) ?? "")?.target, src = part && pkg.text(part);
    if (!part || !src) continue;
    count++;
    let title = "", cover = false;
    const points: string[] = [];
    const shape = (sp: El) => {
      const ph = [...walk(kid(sp, "nvSpPr"))].find((x) => x.name === "ph"), type = ph ? attr(ph, "type") ?? "body" : "";
      if (["dt", "ftr", "sldNum", "hdr"].includes(type)) return;
      const lines = kidsOf(kid(sp, "txBody"), "p").map(lineOf).filter(Boolean);
      if ((type === "title" || type === "ctrTitle") && !title) { title = lines.join(" "); cover = type === "ctrTitle"; } else points.push(...lines);
    };
    const tree = (e: El | undefined) => {
      for (const k of els(e)) {
        if (k.name === "sp") shape(k);
        else if (k.name === "grpSp") tree(k);
        else if (k.name === "pic") pictures++;
        else if (k.name === "AlternateContent") tree(kid(k, "Choice") ?? kid(k, "Fallback"));
        else if (k.name === "graphicFrame") {
          const tbl = [...walk(k)].find((x) => x.name === "tbl");
          if (tbl) for (const tr of kidsOf(tbl, "tr")) { const row = kidsOf(tr, "tc").map((tc) => kidsOf(kid(tc, "txBody"), "p").map(lineOf).filter(Boolean).join(" ")).filter(Boolean).join(" · "); if (row) points.push(row); }
          else pictures++;
        }
      }
    };
    tree(kid(kid(parseXml(src), "cSld"), "spTree"));
    for (const r of relsOf(pkg, part).values()) if (r.type === "notesSlide" && !r.external) {
      const n = pkg.text(r.target);
      const body = n ? [...walk(parseXml(n))].filter((x) => x.name === "sp").find((sp) => [...walk(kid(sp, "nvSpPr"))].some((x) => x.name === "ph" && attr(x, "type") === "body")) : undefined;
      if (body && kidsOf(kid(body, "txBody"), "p").some((p) => lineOf(p))) noted++;
    }
    if (title.length > limits.title) { points.unshift(title); title = `${title.slice(0, limits.title - 1).trim()}…`; }
    const fit = points.flatMap((p) => splitText(p, limits.point));
    if (!fit.length) { slides.push({ title, points: [], layout: cover ? "title" : "points" }); continue; }
    for (let i = 0; i < fit.length; i += limits.points) { if (i) extra++; slides.push({ title, points: fit.slice(i, i + limits.points), layout: "points" }); }
  }
  if (!count) throw new OfficeFileError("no_slides");
  if (slides.length > limits.slides) throw new OfficeFileError("slides_many", [slides.length, limits.slides]);
  const notes: Note[] = [];
  if (pictures) notes.push({ code: "pictures", n: [pictures] });
  if (noted) notes.push({ code: "speaker_notes", n: [noted] });
  if (extra) notes.push({ code: "split_slides", n: [extra] });
  return { slides, notes };
}

/* ---------- Writing ---------- */

const A = "http://schemas.openxmlformats.org/drawingml/2006/main", P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const NS = `xmlns:a="${A}" xmlns:r="${REL}" xmlns:p="${P}"`;
const GROUP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const holder = (id: number, name: string, ph: string, box: string, body: string) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph ${ph}/></p:nvPr></p:nvSpPr><p:spPr>${box}</p:spPr><p:txBody>${body}</p:txBody></p:sp>`;
const xfrm = (x: number, y: number, w: number, h: number) => `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;
const line = (t: string, size?: number) => { const rtl = isRtl(t); return `<a:p>${rtl ? '<a:pPr algn="r" rtl="1"/>' : ""}<a:r><a:rPr lang="en-GB"${size ? ` sz="${size}"` : ""} dirty="0"/><a:t>${escapeXml(t)}</a:t></a:r></a:p>`; };
const EMPTY = '<a:p><a:endParaRPr lang="en-GB"/></a:p>';

export function writePptx(title: string, slides: PptSlide[]): Uint8Array {
  const TITLE_BOX = xfrm(838200, 365125, 10515600, 1325563), BODY_BOX = xfrm(838200, 1825625, 10515600, 4351338), COVER_BOX = xfrm(1524000, 1905000, 9144000, 2387600);
  const files: Record<string, string> = {};
  const slide = (x: PptSlide): string => {
    const cover = x.layout === "title", words = x.points.reduce((n, p) => n + Math.max(60, p.length), 0);
    const size = words > 1500 ? 1200 : words > 1000 ? 1400 : words > 650 ? 1800 : words > 420 ? 2200 : undefined; // long slides get smaller words so they stay on the slide
    return `${XML_HEAD}<p:sld ${NS}><p:cSld><p:spTree>${GROUP}${holder(2, "Title 1", cover ? 'type="ctrTitle"' : 'type="title"', "", `<a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/>${x.title ? line(x.title, x.title.length > 90 ? 2800 : undefined) : EMPTY}`)}${cover ? "" : holder(3, "Content Placeholder 2", 'idx="1"', "", `<a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/>${x.points.map((p) => line(p, size)).join("") || EMPTY}`)}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
  };
  slides.forEach((x, i) => {
    files[`ppt/slides/slide${i + 1}.xml`] = slide(x);
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = relsXml([{ id: "rId1", type: "slideLayout", target: `../slideLayouts/slideLayout${x.layout === "title" ? 1 : 2}.xml` }]);
  });
  const PROMPT = (t: string) => `<a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB"/><a:t>${t}</a:t></a:r></a:p>`;
  const layout = (type: string, name: string, shapes: string) => `${XML_HEAD}<p:sldLayout ${NS} type="${type}" preserve="1"><p:cSld name="${name}"><p:spTree>${GROUP}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  const level = (n: number) => `<a:lvl${n}pPr marL="${228600 + (n - 1) * 457200}" indent="-228600" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPts val="${n === 1 ? 1000 : 500}"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="•"/><a:defRPr sz="${[2800, 2400, 2000, 1800, 1800][n - 1]}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${n}pPr>`;
  const colour = (n: string, v: string) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', ln = `<a:ln w="6350">${fill}</a:ln>`, fx = "<a:effectStyle><a:effectLst/></a:effectStyle>";
  return buildPackage({
    "[Content_Types].xml": typesXml([["ppt/presentation.xml", "officedocument.presentationml.presentation.main"], ["ppt/slideMasters/slideMaster1.xml", "officedocument.presentationml.slideMaster"], ["ppt/slideLayouts/slideLayout1.xml", "officedocument.presentationml.slideLayout"], ["ppt/slideLayouts/slideLayout2.xml", "officedocument.presentationml.slideLayout"], ["ppt/theme/theme1.xml", "officedocument.theme"], ...slides.map((_, i): [string, string] => [`ppt/slides/slide${i + 1}.xml`, "officedocument.presentationml.slide"]), CORE_TYPE]),
    "_rels/.rels": ROOT_RELS("ppt/presentation.xml"),
    "docProps/core.xml": coreXml(title),
    "ppt/presentation.xml": `${XML_HEAD}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join("")}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": relsXml([{ id: "rId1", type: "slideMaster", target: "slideMasters/slideMaster1.xml" }, { id: "rId2", type: "theme", target: "theme/theme1.xml" }, ...slides.map((_, i) => ({ id: `rId${i + 3}`, type: "slide", target: `slides/slide${i + 1}.xml` }))]),
    "ppt/slideMasters/slideMaster1.xml": `${XML_HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GROUP}${holder(2, "Title Placeholder 1", 'type="title"', `${TITLE_BOX}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`, '<a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB"/><a:t>Title</a:t></a:r></a:p>')}${holder(3, "Text Placeholder 2", 'type="body" idx="1"', `${BODY_BOX}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`, '<a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr lvl="0"/><a:r><a:rPr lang="en-GB"/><a:t>Text</a:t></a:r></a:p>')}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/><p:sldLayoutId id="2147483650" r:id="rId2"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/><a:defRPr sz="4000" b="1" kern="1200"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle>${[1, 2, 3, 4, 5].map(level).join("")}</p:bodyStyle><p:otherStyle/></p:txStyles></p:sldMaster>`,
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": relsXml([{ id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" }, { id: "rId2", type: "slideLayout", target: "../slideLayouts/slideLayout2.xml" }, { id: "rId3", type: "theme", target: "../theme/theme1.xml" }]),
    "ppt/slideLayouts/slideLayout1.xml": layout("titleOnly", "Title slide", holder(2, "Title 1", 'type="ctrTitle"', COVER_BOX, '<a:bodyPr anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="5400"/></a:lvl1pPr></a:lstStyle><a:p><a:r><a:rPr lang="en-GB"/><a:t>Title</a:t></a:r></a:p>')),
    "ppt/slideLayouts/slideLayout2.xml": layout("obj", "Title and points", holder(2, "Title 1", 'type="title"', "", PROMPT("Title")) + holder(3, "Content Placeholder 2", 'idx="1"', "", PROMPT("Points"))),
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": relsXml([{ id: "rId1", type: "slideMaster", target: "../slideMasters/slideMaster1.xml" }]),
    "ppt/slideLayouts/_rels/slideLayout2.xml.rels": relsXml([{ id: "rId1", type: "slideMaster", target: "../slideMasters/slideMaster1.xml" }]),
    "ppt/theme/theme1.xml": `${XML_HEAD}<a:theme xmlns:a="${A}" name="EDUCOM"><a:themeElements><a:clrScheme name="EDUCOM"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>${colour("dk2", "1E3A5F")}${colour("lt2", "F1F5F9")}${colour("accent1", "2563EB")}${colour("accent2", "F59E0B")}${colour("accent3", "10B981")}${colour("accent4", "EF4444")}${colour("accent5", "8B5CF6")}${colour("accent6", "64748B")}${colour("hlink", "0563C1")}${colour("folHlink", "954F72")}</a:clrScheme><a:fontScheme name="EDUCOM"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface="Arial"/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${ln.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${fx.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`,
    ...files,
  });
}
