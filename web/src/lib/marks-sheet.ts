/* Marks from an Excel sheet (C-EDU-121). Pure: the sheet's layout and every check, so it is unit-tested. One row a learner,
   matched by admission number; the name is only used to catch a wrong number. Nothing is taken unless every row is right. */

export type SheetCell = string | number | boolean | Date | null | undefined;
export type MarkColumn = { key: string; label: string; max: number };
export type SheetLearner = { id: string; admissionNo: string | null; studentNo: string; firstName: string; lastName: string };
export type SheetIds = { termId: string; streamId: string; subjectId: string };
export type RowProblem = { line: number; message: string };
/** Marks as typed for one learner. A column left blank in the sheet isn't here, so the mark already in EDUCOM stays. */
export type SheetMarks = { studentId: string; line: number; marks: Record<string, number> };

export const COURSEWORK: MarkColumn = { key: "coursework", label: "Coursework", max: 100 };
export const EXAM: MarkColumn = { key: "exam", label: "Exam", max: 100 };
export const ADMISSION = "Admission no.";
export const NAME = "Name";
/** The second sheet, which says which class, subject and term the file is for. */
export const ABOUT = "EDUCOM";
export const MAX_ROWS = 500;

export const columnTitle = (c: MarkColumn) => `${c.label} /${c.max}`;
const str = (c: SheetCell) => (c == null ? "" : String(c)).replace(/\s+/g, " ").trim();
/** How a column title is compared: "Test 1 /40", "test 1" and "Test-1" are the same column. */
export const columnKey = (x: string) => x.toLowerCase().replace(/\s*\/\s*[\d.]+\s*$/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const num = (x: string) => x.toUpperCase().replace(/\s+/g, "");
const words = (x: string) => new Set(x.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^\p{L}]+/u).filter((w) => w.length > 1));
/** What teachers write for a learner who has no mark. */
const NO_MARK = new Set(["-", "–", "—", "ab", "abs", "absent", "x", "n/a", "na"]);

/** The class's sheet: the header, then every learner with the marks EDUCOM has now. */
export function marksSheetRows(learners: SheetLearner[], columns: MarkColumn[], marks: Map<string, Record<string, number | null>>): (string | number | null)[][] {
  return [[ADMISSION, NAME, ...columns.map(columnTitle)],
    ...learners.map((l) => [l.admissionNo || l.studentNo, `${l.lastName} ${l.firstName}`, ...columns.map((c) => marks.get(l.id)?.[c.key] ?? null)])];
}

/** Reads the second sheet, if the file has one. */
export function sheetFor(about: SheetCell[][] | null): SheetIds | null {
  const v = new Map((about ?? []).map((r) => [str(r[0]).toLowerCase(), str(r[1])]));
  const ids = { termId: v.get("term id") ?? "", streamId: v.get("class id") ?? "", subjectId: v.get("subject id") ?? "" };
  return ids.termId && ids.streamId && ids.subjectId ? ids : null;
}
export const aboutRows = (ids: SheetIds, title: string): string[][] => [
  ["This file is for", title], ["Term id", ids.termId], ["Class id", ids.streamId], ["Subject id", ids.subjectId],
  ["", ""], ["How to use it", "Type marks on the first sheet, save, then choose this file on the mark sheet in EDUCOM. A blank box leaves the mark in EDUCOM as it is."],
];

export function checkMarks(rows: SheetCell[][], learners: SheetLearner[], columns: MarkColumn[]): { marks: SheetMarks[]; problems: RowProblem[]; notInSheet: string[] } {
  const fail = (message: string, line = 1) => ({ marks: [], problems: [{ line, message }], notInSheet: [] });
  const at = rows.findIndex((r, i) => i < 10 && r.some((c) => ["admission no", "admission number", "adm no", "student no", "student number"].includes(columnKey(str(c)))));
  if (at < 0) return fail("The sheet needs a column called Admission no. Download this class's sheet and fill it in.");
  const head = rows[at].map((c) => columnKey(str(c)));
  const admCol = head.findIndex((h) => ["admission no", "admission number", "adm no", "student no", "student number"].includes(h));
  const nameCol = head.findIndex((h) => ["name", "student", "learner", "student name", "learner name"].includes(h));
  const cols = columns.map((c) => ({ c, i: head.indexOf(columnKey(c.label)) }));
  const dup = cols.find(({ c }) => head.filter((h) => h === columnKey(c.label)).length > 1);
  if (dup) return fail(`Two columns are called ${dup.c.label}.`, at + 1);
  const used = cols.filter((x) => x.i >= 0);
  if (!used.length) return fail(`The sheet has no marks column. It needs ${columns.map((c) => c.label).join(" or ")}.`, at + 1);
  const known = new Set([admCol, nameCol, ...used.map((x) => x.i)]);
  const extra = rows[at].map((c, i) => ({ t: str(c), i })).find((x) => x.t && !known.has(x.i) && rows.slice(at + 1).some((r) => typeof r[x.i] === "number"));
  if (extra) return fail(`EDUCOM doesn't know the column ${extra.t.slice(0, 40)}. This mark sheet has ${columns.map((c) => c.label).join(", ")}.`, at + 1);
  // A title such as "Test 1 /40" must agree with what EDUCOM marks it out of.
  for (const { c, i } of used) {
    const m = str(rows[at][i]).match(/\/\s*([\d.]+)\s*$/);
    if (m && Number(m[1]) !== c.max) return fail(`${c.label} is marked out of ${c.max} in EDUCOM, but out of ${m[1]} in the sheet.`, at + 1);
  }
  const body = rows.slice(at + 1).map((r, i) => ({ r, line: at + 2 + i })).filter(({ r }) => r.some((c) => str(c) !== ""));
  if (body.length > MAX_ROWS) return fail(`Up to ${MAX_ROWS} rows at a time.`);

  const find = (raw: string): SheetLearner | "none" | "several" => {
    const n = num(raw);
    for (const get of [(l: SheetLearner) => l.admissionNo, (l: SheetLearner) => l.studentNo]) {
      const hit = learners.filter((l) => num(get(l) ?? "") === n && n);
      if (hit.length === 1) return hit[0];
      if (hit.length > 1) return "several";
    }
    // Excel drops the zeros in front of a number: 0012 comes back as 12.
    if (/^\d+$/.test(n)) {
      const hit = learners.filter((l) => /^0*\d+$/.test(num(l.admissionNo ?? "")) && num(l.admissionNo ?? "").replace(/^0+/, "") === n.replace(/^0+/, ""));
      if (hit.length === 1) return hit[0];
      if (hit.length > 1) return "several";
    }
    return "none";
  };

  const problems: RowProblem[] = [], marks: SheetMarks[] = [], seen = new Map<string, number>();
  for (const { r, line } of body) {
    const adm = str(r[admCol]), name = nameCol >= 0 ? str(r[nameCol]) : "";
    const typed = used.some(({ i }) => str(r[i]) !== "");
    if (!adm) { if (typed || name) problems.push({ line, message: "the admission number is missing" }); continue; }
    const l = find(adm);
    if (l === "none") { problems.push({ line, message: `no learner in this class has the admission number ${adm.slice(0, 40)}` }); continue; }
    if (l === "several") { problems.push({ line, message: `more than one learner in this class has the admission number ${adm.slice(0, 40)}` }); continue; }
    if (seen.has(l.id)) { problems.push({ line, message: `${l.firstName} ${l.lastName} is already on row ${seen.get(l.id)}` }); continue; }
    seen.set(l.id, line);
    const mine = words(`${l.firstName} ${l.lastName}`);
    if (name && words(name).size && ![...words(name)].some((w) => mine.has(w))) {
      problems.push({ line, message: `${adm.slice(0, 40)} belongs to ${l.firstName} ${l.lastName}, but the row says ${name.slice(0, 60)}` }); continue;
    }
    const got: Record<string, number> = {};
    for (const { c, i } of used) {
      const raw = r[i], t = str(raw);
      if (t === "" || NO_MARK.has(t.toLowerCase())) continue;
      const n = typeof raw === "number" ? raw : /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : NaN;
      if (!Number.isFinite(n)) problems.push({ line, message: `${c.label}: "${t.slice(0, 20)}" isn't a mark` });
      else if (n < 0 || n > c.max) problems.push({ line, message: `${c.label}: ${t.slice(0, 20)} isn't between 0 and ${c.max}` });
      else got[c.key] = Math.round(n * 100) / 100;
    }
    if (Object.keys(got).length) marks.push({ studentId: l.id, line, marks: got });
  }
  // A column of percentages reads as 0.67 for 67%, which would give everyone a mark near zero.
  for (const { c } of used) {
    const v = marks.map((m) => m.marks[c.key]).filter((n) => n != null);
    if (c.max > 1 && v.length >= 3 && v.every((n) => n <= 1) && v.some((n) => n > 0 && n < 1)) problems.push({ line: at + 1, message: `${c.label} looks like percentages (0.67 for 67%). Type marks out of ${c.max}.` });
  }
  if (!marks.length && !problems.length) problems.push({ line: at + 1, message: "The sheet has no marks in it yet." });
  return { marks: problems.length ? [] : marks, problems, notInSheet: learners.filter((l) => !seen.has(l.id)).map((l) => `${l.firstName} ${l.lastName}`) };
}
