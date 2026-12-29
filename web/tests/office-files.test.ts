import { test } from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import { officeFile, openFile, safeName, sheetsIn } from "../src/lib/office/files";
import { OfficeFileError, parseXml } from "../src/lib/office/package";
import { readDocx, writeDocx } from "../src/lib/office/docx";
import { readXlsx, serialToText, shiftFormula, sheetName, writeXlsx } from "../src/lib/office/xlsx";
import { readPptx, splitText, writePptx } from "../src/lib/office/pptx";
import { noteText, problemText } from "../src/lib/office/notes";
import { inlineRuns, parseMarkdown } from "../src/lib/office/markdown";
import { markdownToHtml, cleanContent } from "../src/lib/workspace-rules";
import { exportFile, formatProblem } from "../src/lib/workspace-export";
import { evaluate } from "../src/lib/sheet-eval";

const LIM = { rows: 1000, cols: 26, cell: 5000 }, SL = { slides: 60, title: 200, points: 12, point: 300 };
const zip = (f: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])));
const code = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof OfficeFileError) return e.code; throw e; } return null; };
const RELS = (items: [string, string, string, boolean?][]) => `<Relationships xmlns="r">${items.map(([id, type, t, ext]) => `<Relationship Id="${id}" Type="http://x/${type}" Target="${t}"${ext ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`;
const word = (body: string, extra: Record<string, string> = {}, rels: [string, string, string, boolean?][] = []) => zip({ "word/document.xml": `<w:document xmlns:w="w" xmlns:r="r"><w:body>${body}</w:body></w:document>`, "word/_rels/document.xml.rels": RELS(rels), ...extra });
const p = (inner: string, pr = "") => `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ""}${inner}</w:p>`, r = (t: string, pr = "") => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${t}</w:t></w:r>`;

test("Word: a document goes out and comes back the same", () => {
  const md = "# Scheme of work\n\nSome **bold**, *italic*, ***both*** and [a link](https://example.org/a?b=1&c=2).\n\n1. one\n2. two\n\nbetween\n\n3. three\n\n- dot\n- 5 \\* 3 \\* 2\n\n| Week | Topic |\n| --- | --- |\n| 1 | Cells<br>and tissue |\n| 2 | a\\|b |\n\nline one\nline two\n\nخطة العمل";
  const back = readDocx(writeDocx("Plan", md));
  assert.equal(back.markdown, md);
  assert.deepEqual(back.notes, []);
});

test("Word: tracked changes, hidden words, breaks, links, text boxes and pictures", () => {
  const out = readDocx(word(
    p(r("Kept ") + `<w:ins>${r("added")}</w:ins><w:del><w:r><w:delText>removed</w:delText></w:r></w:del>` + r("secret", "<w:vanish/>") + r(" not bold", '<w:b w:val="0"/>'))
    + p(r("one") + "<w:r><w:br/></w:r>" + r("- two"))
    + p(`<w:hyperlink r:id="h1">${r("site")}</w:hyperlink> <w:hyperlink r:id="h2">${r("bad")}</w:hyperlink>`)
    + p('<w:r><w:drawing><a:blip r:embed="i"/></w:drawing></w:r><w:r><mc:AlternateContent><mc:Choice><w:drawing><w:txbxContent>' + p(r("In a box")) + "</w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><w:txbxContent>" + p(r("In a box")) + "</w:txbxContent></w:pict></mc:Fallback></mc:AlternateContent></w:r>")
    + p(r("7. A question typed by hand")) + p(r("# not a heading")), {}, [["h1", "hyperlink", "https://example.org", true], ["h2", "hyperlink", "javascript:alert(1)", true]]));
  assert.equal(out.markdown, "Kept added not bold\n\none\n\\- two\n\n[site](https://example.org)bad\n\nIn a box\n\n7\\. A question typed by hand\n\n\\# not a heading");
  assert.deepEqual(out.notes, [{ code: "pictures", n: [1] }]);
  assert.match(markdownToHtml(out.markdown), /<p>7\. A question typed by hand<\/p>/);
});

test("Word: headings by style, numbered lists that carry on, lettered sub-items", () => {
  const styles = '<w:styles xmlns:w="w"><w:style w:styleId="T1"><w:name w:val="heading 2"/></w:style><w:style w:styleId="Mine"><w:name w:val="My head"/><w:basedOn w:val="T1"/></w:style></w:styles>';
  const lvl = (i: number, f: string, t: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${f}"/><w:lvlText w:val="${t}"/></w:lvl>`;
  const numbering = `<w:numbering xmlns:w="w"><w:abstractNum w:abstractNumId="4">${lvl(0, "decimal", "%1.")}${lvl(1, "lowerLetter", "(%2)")}</w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="4"/></w:num></w:numbering>`;
  const li = (t: string, d = 0) => p(r(t), `<w:numPr><w:ilvl w:val="${d}"/><w:numId w:val="7"/></w:numPr>`);
  const out = readDocx(word(p(r("Head", "<w:b/>"), '<w:pStyle w:val="Mine"/>') + li("a") + li("b", 1) + li("c", 1) + li("d") + p(r("text")) + li("e") + li("f", 1), { "word/styles.xml": styles, "word/numbering.xml": numbering }, [["s", "styles", "styles.xml"], ["n", "numbering", "numbering.xml"]]));
  assert.equal(out.markdown, "## Head\n\n1. a\n  - (a) b\n  - (b) c\n2. d\n\ntext\n\n3. e\n  - (a) f");
  assert.match(markdownToHtml(out.markdown), /<ol start="3">/);
});

const book = (sheets: Record<string, string>, o: { shared?: string[]; styles?: string; pr?: string } = {}) => zip({
  "xl/workbook.xml": `<x:workbook xmlns:x="s" xmlns:r="r"><x:workbookPr${o.pr ?? ""}/><x:sheets>${Object.keys(sheets).map((n, i) => `<x:sheet name="${n}" sheetId="${i + 1}" r:id="r${i}"${n.startsWith("Hidden") ? ' state="hidden"' : ""}/>`).join("")}</x:sheets></x:workbook>`,
  "xl/_rels/workbook.xml.rels": RELS([...Object.keys(sheets).map((_, i): [string, string, string] => [`r${i}`, "worksheet", `worksheets/s${i}.xml`]), ["ss", "sharedStrings", "sharedStrings.xml"], ["st", "styles", "styles.xml"]]),
  "xl/sharedStrings.xml": `<sst>${(o.shared ?? []).map((x) => `<si>${x}</si>`).join("")}</sst>`,
  "xl/styles.xml": o.styles ?? "<styleSheet/>",
  ...Object.fromEntries(Object.values(sheets).map((x, i) => [`xl/worksheets/s${i}.xml`, `<worksheet><sheetData>${x}</sheetData></worksheet>`])),
});

test("Excel: numbers, text, dates, phone numbers and formulas go out and come back", () => {
  const cells = [["Name", "Phone", "CA", "Exam", "Total", "Grade"], ["Amina & <co>", "0772123456", "20", "60.5", "=C2+D2", '=IF(E2>=80,"Pass","Retake")'], ["Ben", "", "10", "", "=SUM(C2:C3)", "=CONCAT(A3,\"-\",C3)"], ["2026-02-08", "'=typed", "TRUE", "=1/0", "=ROUND(2/3,2)", "line\nbreak"]];
  const back = readXlsx(writeXlsx("Marks", cells), LIM).read();
  assert.deepEqual(back.cells, cells);
  assert.deepEqual(back.notes, []);
});

test("Excel: only formulas EDUCOM runs are written as formulas; the rest is text", () => {
  const back = JSON.stringify(readXlsx(writeXlsx("x", [["=WEBSERVICE(\"http://evil\")", "=cmd|' /C calc'!A0", "=HYPERLINK(\"http://evil\",\"x\")"]]), LIM).read().cells);
  assert.equal(back, JSON.stringify([["'=WEBSERVICE(\"http://evil\")", "'=cmd|' /C calc'!A0", "'=HYPERLINK(\"http://evil\",\"x\")"]]));
});

test("Excel: shared formulas, unsupported formulas, different answers and hidden sheets", () => {
  const c = (ref: string, v: string, f = "", a = "") => `<c r="${ref}"${a}>${f}<v>${v}</v></c>`;
  const wb = readXlsx(book({
    Marks: `<row r="1">${c("A1", "1")}${c("B1", "2", '<f t="shared" ref="B1:B3" si="0">A1*2</f>')}</row><row r="2">${c("A2", "5")}${c("B2", "10", '<f t="shared" si="0"/>')}</row><row>${c("A3", "0", "", ' t="s"')}${c("B3", "99", "<f>VLOOKUP(A1,A:B,2)</f>")}${c("C3", "7", "<f>A1+A2</f>")}${c("D3", "6", "<f>_xlfn.SUM(A1:A2)</f>")}</row>`,
    Hidden1: "", "Term 2": `<row r="4"><c r="C4" t="inlineStr"><is><t>hi</t></is></c></row>`,
  }, { shared: ["<r><t>Rich </t></r><r><rPr/><t>text</t></r><rPh><t>x</t></rPh>"] }), LIM);
  assert.deepEqual(wb.sheets, ["Marks", "Term 2"]);
  const m = wb.read();
  assert.deepEqual(m.cells, [["1", "=A1*2", "", ""], ["5", "=A2*2", "", ""], ["Rich text", "99", "7", "=SUM(A1:A2)"]]);
  assert.deepEqual(m.notes, [{ code: "formulas_fixed", n: [2] }]);
  assert.deepEqual(wb.read("Term 2").cells[3], ["", "", "hi"]);
  assert.equal(code(() => wb.read("Hidden1")), "sheet_missing");
});

test("Excel: dates, limits, and text that looks like a formula", () => {
  assert.equal(serialToText(46061, false), "2026-02-08");
  assert.equal(serialToText(46061.604166667, false), "2026-02-08 14:30");
  assert.equal(serialToText(0.5, false), "12:00");
  assert.equal(serialToText(1, false), "1900-01-01");
  const styles = '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy;@"/><numFmt numFmtId="171" formatCode="[Red]0.00"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>';
  assert.deepEqual(readXlsx(book({ A: '<row r="1"><c r="A1" s="1"><v>46061</v></c><c r="B1" s="2"><v>3.5</v></c><c r="C1" t="str"><v>=1+1</v></c><c r="D1" t="b"><v>1</v></c></row>' }, { styles }), LIM).read().cells, [["2026-02-08", "3.5", "'=1+1", "TRUE"]]);
  assert.equal(code(() => readXlsx(book({ A: '<row r="1001"><c r="A1001"><v>1</v></c></row>' }), LIM).read()), "sheet_size");
  assert.equal(code(() => readXlsx(book({ A: '<row r="1"><c r="AA1"><v>1</v></c></row>' }), LIM).read()), "sheet_size");
  assert.equal(shiftFormula('A1+$B$2&"A1"+SUM(C1:C9)', 1, 2), 'C2+$B$2&"A1"+SUM(E2:E10)');
  assert.equal(shiftFormula("A1", -1, 0), "#REF!");
  assert.equal(sheetName("S1/S2: marks [2026]?"), "S1 S2 marks 2026");
  assert.equal(sheetName("///"), "Sheet1");
});

test("spreadsheets keep phone and index numbers as text (C-EDU-130)", () => {
  assert.deepEqual(evaluate([["0772123456", "0.5", "0", "12345678901234567", "=A1+1", "-3"]]), [["0772123456", 0.5, 0, "12345678901234567", 772123457, -3]]);
});

test("PowerPoint: a deck goes out and comes back; long slides split; notes and pictures counted", () => {
  const deck = [{ title: "Cells & tissue", points: [], layout: "title" as const }, { title: "Parts", points: ["Nucleus <1>", "خلية"], layout: "points" as const }, { title: "", points: ["No title"], layout: "points" as const }];
  assert.deepEqual(readPptx(writePptx("Deck", deck), SL), { slides: deck, notes: [] });
  const sp = (type: string, paras: string[]) => `<p:sp><p:nvSpPr><p:cNvPr/><p:nvPr>${type ? `<p:ph type="${type}"/>` : ""}</p:nvPr></p:nvSpPr><p:txBody>${paras.map((x) => `<a:p><a:r><a:t>${x}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp>`;
  const pkg = zip({
    "ppt/presentation.xml": '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="a"/></p:sldIdLst></p:presentation>', "ppt/_rels/presentation.xml.rels": RELS([["a", "slide", "slides/slide9.xml"]]),
    "ppt/slides/slide9.xml": `<p:sld><p:cSld><p:spTree>${sp("sldNum", ["9"])}${sp("title", ["Big"])}<p:grpSp>${sp("", Array.from({ length: 14 }, (_, i) => `p${i}`))}</p:grpSp><p:pic/></p:spTree></p:cSld></p:sld>`,
    "ppt/slides/_rels/slide9.xml.rels": RELS([["n", "notesSlide", "../notesSlides/n1.xml"]]), "ppt/notesSlides/n1.xml": `<p:notes><p:cSld><p:spTree>${sp("body", ["say this"])}</p:spTree></p:cSld></p:notes>`,
  });
  const out = readPptx(pkg, SL);
  assert.deepEqual(out.slides.map((x) => [x.title, x.points.length]), [["Big", 12], ["Big", 2]]);
  assert.deepEqual(out.notes.map((n) => n.code), ["pictures", "speaker_notes", "split_slides"]);
  assert.deepEqual(splitText("aaa bbb ccc", 7), ["aaa bbb", "ccc"]);
});

test("opening a file: kinds, limits and plain reasons", () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  assert.deepEqual(openFile("notes.txt", enc("Hi\r\nthere")).content, { markdown: "Hi\nthere" });
  const page = openFile("My page.html", enc("<h1>x</h1>"));
  assert.deepEqual([page.kind, page.title], ["code", "My page"]);
  assert.ok(cleanContent("code", page.content).ok);
  assert.equal(code(() => openFile("marks.csv", enc("a,b"))), "csv");
  assert.equal(code(() => openFile("old.doc", enc("x"))), "old_type");
  assert.equal(code(() => openFile("a.exe", enc("x"))), "unknown_type");
  assert.equal(code(() => openFile("a.docx", enc("not a zip"))), "damaged");
  assert.equal(code(() => openFile("a.docx", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))), "old_or_locked");
  assert.equal(code(() => openFile("a.xlsx", new Uint8Array(10 * 1024 * 1024 + 1))), "too_big");
  assert.equal(code(() => openFile("a.docx", writeXlsx("x", [["1"]]))), "damaged");
  assert.equal(code(() => openFile("long.txt", enc("x".repeat(200_001)))), "doc_long");
  assert.deepEqual(sheetsIn("a.xlsx", writeXlsx("Term 1", [["1"]])), ["Term 1"]);
  assert.deepEqual(sheetsIn("a.docx", new Uint8Array()), []);
  assert.match(problemText(new OfficeFileError("too_big", [10]))!, /up to 10 MB/);
  assert.equal(problemText(new Error("x")), null);
  assert.match(noteText({ code: "pictures", n: [3] }), /\(3\)/);
  assert.equal(safeName("Ebiwandiiko: S1/S2 ŋ?"), "Ebiwandiiko S1 S2 ŋ");
});

test("files from strangers: entity bombs, zip bombs and broken XML are refused", () => {
  assert.equal(code(() => parseXml('<!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>')), "damaged");
  assert.equal(code(() => parseXml("<a><b></a>")), "damaged");
  assert.equal(code(() => parseXml("<a>".repeat(1000))), "damaged");
  const bomb = zipSync({ "word/document.xml": new Uint8Array(41 * 1024 * 1024) }, { level: 9 });
  assert.ok(bomb.length < 100_000);
  assert.equal(code(() => openFile("a.docx", bomb)), "too_big_inside");
  // A package that lies about how big a part is.
  const lie = zipSync({ "word/document.xml": strToU8("<w:document><w:body/></w:document>".repeat(500)) });
  const at = Buffer.from(lie).lastIndexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  new DataView(lie.buffer, lie.byteOffset).setUint32(at + 24, 10, true);
  assert.equal(code(() => openFile("a.docx", lie)), "damaged");
});

test("document text: tables, kept marks and runs", () => {
  assert.deepEqual(parseMarkdown("| a | b |\n|---|---|\n| 1 |"), [{ t: "table", rows: [["a", "b"], ["1", ""]] }]);
  assert.match(markdownToHtml("| <b> | x |\n| --- | --- |\n| **y**<br>z | 2 |"), /<th>&lt;b&gt;<\/th>.*<td><strong>y<\/strong><br>z<\/td>/);
  assert.equal(markdownToHtml("| just a line |"), "<p>| just a line |</p>");
  assert.equal(markdownToHtml("\\*not italic\\* and \\\\ and C:\\temp"), "<p>*not italic* and \\ and C:\\temp</p>");
  assert.ok(!markdownToHtml('\\[x](https://a.org)').includes("<a "));
  assert.deepEqual(inlineRuns("a **b & c** [d](https://e.org?x=1&y=2)").map((x) => [x.text, x.bold, x.link ?? ""]), [["a ", false, ""], ["b & c", true, ""], [" ", false, ""], ["d", false, "https://e.org?x=1&y=2"]]);
});

test("exports: spreadsheets are Excel, never CSV; other formats on request (C-EDU-130)", () => {
  const x = exportFile("sheet", "Marks", { cells: [["1", "=A1*2"]] });
  assert.equal(x.fileName, "Marks.xlsx"); assert.equal(x.body, "");
  assert.deepEqual(readXlsx(x.bytes, LIM).read().cells, [["1", "=A1*2"]]);
  assert.equal(exportFile("doc", "T", { markdown: "# Hi" }).contentType, "text/html");
  assert.equal(readDocx(exportFile("doc", "T", { markdown: "# Hi" }, "docx").bytes).markdown, "# Hi");
  assert.equal(exportFile("slides", "T", { slides: [{ title: "A", points: ["b"], layout: "points" }] }, "pptx").fileName, "T.pptx");
  assert.match(formatProblem("sheet", "csv")!, /xlsx/);
  assert.equal(officeFile("design", "x", {}), null);
});
