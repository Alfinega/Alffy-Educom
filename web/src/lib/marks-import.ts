import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { readSheet } from "read-excel-file/node";
import writeExcelFile from "write-excel-file/node";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { safeCell } from "./csv";
import { UserError } from "./errors";
import { testMarksOf, testsOf } from "./class-tests-read";
import { recordCapRefusal } from "./export-guard";
import { streamLabel, streamsOf, termsOf } from "./queries";
import { canEnterGrades } from "./scope";
import { ABOUT, aboutRows, checkMarks, COURSEWORK, EXAM, marksSheetRows, sheetFor, type MarkColumn, type SheetCell, type SheetIds, type SheetLearner } from "./marks-sheet";

/* Marks from Excel (C-EDU-121), shared by the mark sheet, the download and the API. Reading a file never saves anything:
   the marks go into the mark sheet, and are saved by the same action as typed ones. */

const MAX_BYTES = 1_000_000;

/** The open mark sheet as an Excel sheet sees it, or a refusal. */
export async function marksContext(ctx: Ctx, ids: SheetIds) {
  if (!ctx.perms.has("grades.enter")) throw new Forbidden("Only teachers enter marks.");
  const [term, stream, subject] = await Promise.all([
    termsOf(ctx.school.id).then((x) => x.find((t) => t.id === ids.termId)),
    streamsOf(ctx.school.id).then((x) => x.find((t) => t.id === ids.streamId)),
    db.query.subjects.findFirst({ where: and(eq(s.subjects.id, ids.subjectId), eq(s.subjects.schoolId, ctx.school.id)) }),
  ]);
  if (!term || !stream || !subject) throw new UserError("Choose a term, class and subject.");
  if (!(await canEnterGrades(ctx, stream.id, subject.id))) throw new Forbidden("You can only enter marks for your own classes and subjects.");
  if (stream.curriculum === "lsc") throw new UserError("This class follows the Lower Secondary Curriculum. Enter its scores on Competency scores.");
  const learners: SheetLearner[] = await db.select({ id: s.students.id, admissionNo: s.students.admissionNo, studentNo: s.students.studentNo, firstName: s.students.firstName, lastName: s.students.lastName })
    .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.streamId, stream.id), eq(s.enrolments.yearId, term.yearId), eq(s.enrolments.schoolId, ctx.school.id))).orderBy(asc(s.students.lastName), asc(s.students.firstName));
  const saved = learners.length ? await db.select().from(s.assessments).where(and(eq(s.assessments.schoolId, ctx.school.id), eq(s.assessments.termId, term.id), eq(s.assessments.subjectId, subject.id), inArray(s.assessments.studentId, learners.map((l) => l.id)))) : [];
  const n = (v: string | null) => (v == null ? null : Number(v));
  // With tests on the sheet (C-EDU-122) each test has its own column and coursework is worked out from them.
  const tests = await testsOf(db, ctx.school.id, { termId: term.id, streamId: stream.id, subjectId: subject.id });
  const testMarks = await testMarksOf(db, tests.map((x) => x.id));
  const columns: MarkColumn[] = [...(tests.length ? tests.map((x) => ({ key: x.id, label: x.name, max: x.maxMark })) : [COURSEWORK]), EXAM];
  const marks = new Map(learners.map((l) => {
    const a = saved.find((x) => x.studentId === l.id);
    return [l.id, { coursework: n(a?.coursework ?? null), exam: n(a?.exam ?? null), ...testMarks.get(l.id) } as Record<string, number | null>];
  }));
  return { term, stream, subject, learners, tests, columns, marks, published: new Set(saved.filter((a) => a.status === "published").map((a) => a.studentId)), title: `${subject.name} · ${streamLabel(stream)} · ${term.name} ${term.year}` };
}

/** The class's sheet to fill in, with the marks EDUCOM has now. */
export async function marksWorkbook(ctx: Ctx, ids: SheetIds): Promise<{ file: Buffer; name: string }> {
  const m = await marksContext(ctx, ids);
  if (!m.learners.length) throw new UserError("No students enrolled in this class.");
  const tooMany = await recordCapRefusal(ctx, "grades.sheet", m.learners.length);
  if (tooMany) throw new UserError(tooMany);
  const cell = (v: string | number | null, bold = false) => (v == null || v === "" ? null : { value: typeof v === "string" ? safeCell(v) : v, ...(bold ? { fontWeight: "bold" as const } : {}) });
  const file = await writeExcelFile([
    { sheet: "Marks", columns: [{ width: 20 }, { width: 30 }, ...m.columns.map(() => ({ width: 18 }))], data: marksSheetRows(m.learners, m.columns, m.marks).map((r, i) => r.map((v) => cell(v, i === 0))) },
    { sheet: ABOUT, columns: [{ width: 20 }, { width: 90 }], data: aboutRows(ids, m.title).map((r) => r.map((v) => cell(v))) },
  ]).toBuffer();
  await audit(ctx, "grades.sheet", "assessment_sheet", `${ids.termId}:${ids.streamId}:${ids.subjectId}`, { learners: m.learners.length });
  return { file, name: `${m.subject.code}-${m.stream.level}-${m.stream.name}-${m.term.name}-${m.term.year}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-marks.xlsx" };
}

/** Reads a filled-in sheet and checks every row. Saves nothing. */
export async function readMarksWorkbook(ctx: Ctx, ids: SheetIds, file: Buffer) {
  if (!file.length) throw new UserError("Choose an Excel file (.xlsx) first.");
  if (file.length > MAX_BYTES) throw new UserError("That file is over 1 MB. Use the sheet you download here.");
  const m = await marksContext(ctx, ids);
  let rows: SheetCell[][];
  try { rows = (await readSheet(file)) as SheetCell[][]; } catch { throw new UserError("That file couldn't be read as an Excel workbook. Open it in Excel, save as .xlsx and try again."); }
  const made = sheetFor(await readSheet(file, ABOUT).then((x) => x as SheetCell[][], () => null));
  if (made && (made.termId !== ids.termId || made.streamId !== ids.streamId || made.subjectId !== ids.subjectId)) {
    throw new UserError("That sheet was downloaded for another class, subject or term. Open that mark sheet, or choose the right file.");
  }
  return { ...checkMarks(rows, m.learners, m.columns), context: m };
}
