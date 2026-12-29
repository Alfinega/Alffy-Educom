import { test } from "node:test";
import assert from "node:assert/strict";
import { aboutRows, checkMarks, COURSEWORK, EXAM, marksSheetRows, sheetFor, type SheetCell, type SheetLearner } from "../src/lib/marks-sheet";

/* Marks from Excel (C-EDU-121). */

const L = (id: string, admissionNo: string | null, firstName: string, lastName: string, studentNo = `STU-${id}`): SheetLearner => ({ id, admissionNo, studentNo, firstName, lastName });
const cls = [L("a", "ADM/2023/0001", "Aisha", "Nansubuga"), L("b", "0012", "Brian", "Ssempijja"), L("c", null, "Clare", "Atim"), L("d", "0100", "José", "Kató")];
const cols = [COURSEWORK, EXAM];
const H = ["Admission no.", "Name", "Coursework /100", "Exam /100"];
const run = (...rows: SheetCell[][]) => checkMarks([H, ...rows], cls, cols);

test("the class sheet comes back as it went out", () => {
  const rows = marksSheetRows(cls, cols, new Map([["a", { coursework: 55, exam: 61.5 }], ["b", { coursework: 0, exam: null }]]));
  assert.deepEqual(rows[1], ["ADM/2023/0001", "Nansubuga Aisha", 55, 61.5]);
  assert.equal(rows[3][0], "STU-c");
  const r = checkMarks(rows, cls, cols);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.marks, [{ studentId: "a", line: 2, marks: { coursework: 55, exam: 61.5 } }, { studentId: "b", line: 3, marks: { coursework: 0 } }]);
  const ids = { termId: "t", streamId: "s", subjectId: "x" };
  assert.deepEqual(sheetFor(aboutRows(ids, "Physics")), ids);
  assert.equal(sheetFor(null), null);
});

test("admission numbers as people type them", () => {
  assert.equal(run([" adm/2023/0001 ", "", 50, null]).marks[0].studentId, "a");
  assert.equal(run([12, "", 50, null]).marks[0].studentId, "b"); // Excel dropped the zeros
  assert.equal(run(["STU-c", "", 50, null]).marks[0].studentId, "c");
  assert.equal(run(["0100", "kato jose", "66,5", "ab"]).marks[0].marks.coursework, 66.5); // accents, comma, absent
  assert.match(run([10, "", 50, null]).problems[0].message, /no learner/);
  const twins = [L("a", "7", "A", "Aa"), L("b", "07", "B", "Bb"), L("c", "007", "C", "Cc")];
  assert.equal(checkMarks([H, [7, "", 50, 50]], twins, cols).marks[0].studentId, "a");
  assert.match(checkMarks([H, ["0007", "", 50, 50]], twins, cols).problems[0].message, /more than one/);
});

test("one wrong row stops the whole sheet", () => {
  const good: SheetCell[] = ["ADM/2023/0001", "", 50, 60];
  const bad: [SheetCell[], RegExp][] = [
    [["0012", "", 101, 5], /between 0 and 100/], [["0012", "", -1, 5], /between 0 and 100/], [["0012", "", "sixty", 5], /isn't a mark/], [["0012", "", "1e3", 5], /isn't a mark/],
    [["", "Brian", 40, 5], /missing/], [["ADM/2023/0001", "", 40, 5], /already on row 2/], [["0012", "Clare Atim", 40, 5], /belongs to Brian/], [["9999", "", 1, 1], /no learner/],
  ];
  for (const [row, m] of bad) { const r = run(good, row); assert.match(r.problems[0].message, m); assert.equal(r.problems[0].line, 3); assert.deepEqual(r.marks, []); }
});

test("columns", () => {
  assert.match(checkMarks([["Name", "Exam"], ["x", 5]], cls, cols).problems[0].message, /Admission no/);
  assert.match(checkMarks([["Adm No", "Name"], ["0012", "x"]], cls, cols).problems[0].message, /no marks column/);
  assert.match(checkMarks([["Adm No", "Exam", "exam"], ["0012", 1, 2]], cls, cols).problems[0].message, /Two columns/);
  assert.match(checkMarks([["Adm No", "Exam /60"], ["0012", 1]], cls, cols).problems[0].message, /out of 100 in EDUCOM/);
  assert.match(checkMarks([["Adm No", "Exam", "Quiz"], ["0012", 1, 4]], cls, cols).problems[0].message, /column Quiz/);
  // A school heading above the table, and only one of the two columns.
  const r = checkMarks([["Mutundwe Hill"], [], ["Adm No", "Exam"], ["0012", 71]], cls, cols);
  assert.deepEqual(r.marks, [{ studentId: "b", line: 4, marks: { exam: 71 } }]);
  assert.equal(r.notInSheet.length, 3);
});

test("percentages and empty sheets are caught", () => {
  assert.match(run(["ADM/2023/0001", "", 0.67, null], ["0012", "", 0.5, null], ["0100", "", 1, null]).problems[0].message, /percentages/);
  assert.match(run(["ADM/2023/0001", "", null, null]).problems[0].message, /no marks in it/);
  assert.match(checkMarks([], cls, cols).problems[0].message, /Admission no/);
});
