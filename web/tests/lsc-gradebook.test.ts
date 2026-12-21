import { test } from "node:test";
import assert from "node:assert/strict";
import { lscReopenSchema, lscSheetFormSchema, projectFormSchema } from "../../brain/src/schemas";
import { average, descriptorFor, parseScore, projectScore, takesSubject, yearLevel } from "../src/lib/lsc-scores";

const A = "0b9f5c2e-1a7d-4c3e-9f7a-2d4b6e8a1c3f", B = "1c9f5c2e-1a7d-4c3e-9f7a-2d4b6e8a1c3f", T = "2d9f5c2e-1a7d-4c3e-9f7a-2d4b6e8a1c3f";

test("score boxes take 0–3 or a mark scaled to 3, to one decimal", () => {
  assert.deepEqual(parseScore("2.4"), { score: 2.4 });
  assert.deepEqual(parseScore(" 3 "), { score: 3 });
  assert.deepEqual(parseScore("2,45"), { score: 2.5 });
  assert.deepEqual(parseScore("7/10"), { score: 2.1 });
  assert.deepEqual(parseScore("13 / 20"), { score: 2 });
  assert.deepEqual(parseScore("0"), { score: 0 });
  assert.deepEqual(parseScore(""), { score: null });
  assert.match(parseScore("4").error!, /above 3/);
  assert.match(parseScore("11/10").error!, /more than it is out of/);
  assert.match(parseScore("5/0").error!, /more than 0/);
  assert.match(parseScore("good").error!, /not a score/);
});

test("descriptors: 2.5 and up Outstanding, 1.5 to 2.4 Moderate, below Basic", () => {
  assert.equal(descriptorFor(3)?.label, "Outstanding");
  assert.equal(descriptorFor(2.5)?.label, "Outstanding");
  assert.equal(descriptorFor(2.4)?.label, "Moderate");
  assert.equal(descriptorFor(1.5)?.label, "Moderate");
  assert.equal(descriptorFor(1.4)?.label, "Basic");
  assert.equal(descriptorFor(0)?.level, 1);
  assert.equal(descriptorFor(null), null);
});

test("averages, project score and the year level", () => {
  assert.equal(average([2, 3, null, 2.5]), 2.5);
  assert.equal(average([]), null);
  assert.equal(projectScore({ implementation: 3, reporting: 2, dissemination: null }), 2.5);
  assert.deepEqual(yearLevel(2.5, 2, 20), { level: 2.1, complete: true });
  assert.deepEqual(yearLevel(2.5, null, 20), { level: 2.5, complete: false });
  assert.deepEqual(yearLevel(null, 1.8, 20), { level: 1.8, complete: false });
  assert.deepEqual(yearLevel(null, null), { level: null, complete: false });
  assert.deepEqual(yearLevel(3, 1, 50), { level: 2, complete: true });
});

test("an S3–S4 elective is taken only by learners who chose it", () => {
  const agr = { id: "agr", lscCompulsoryUpper: false, lscElectiveGroup: "practical" };
  const eng = { id: "eng", lscCompulsoryUpper: true, lscElectiveGroup: null };
  assert.equal(takesSubject(agr, false, undefined), true, "S1 and S2: everyone");
  assert.equal(takesSubject(agr, true, undefined), false);
  assert.equal(takesSubject(agr, true, new Set(["agr"])), true);
  assert.equal(takesSubject(eng, true, undefined), true);
});

test("the sheet form: scores, notes and end of year, with errors on the right box", () => {
  const v = lscSheetFormSchema.parse({ termId: A, streamId: A, subjectId: A, intent: "save", [`s:${A}:${T}`]: "7/10", [`s:${B}:${T}`]: "", [`g:${A}`]: " Works well with others ", [`r:${A}`]: "", [`e:${A}`]: "2.6", junk: "x" });
  assert.deepEqual(v.cells, [{ studentId: A, topicId: T, score: 2.1 }, { studentId: B, topicId: T, score: null }]);
  assert.deepEqual(v.notes, [{ studentId: A, genericSkills: "Works well with others", remark: null, endOfYear: 2.6 }]);
  const bad = lscSheetFormSchema.safeParse({ termId: A, streamId: A, subjectId: A, intent: "submit", [`s:${A}:${T}`]: "9" });
  assert.equal(bad.success, false);
  assert.deepEqual(bad.error!.issues[0].path, [`s:${A}:${T}`]);
  assert.match(bad.error!.issues[0].message, /above 3/);
  assert.equal(lscReopenSchema.safeParse({ sheetId: A, reason: "typo" }).success, false);
});

test("the project form", () => {
  const p = projectFormSchema.parse({ id: "", studentId: A, termId: A, subjectId: "", title: "School garden", implementation: "2.46", reporting: "", dissemination: "3", forUneb: "on" });
  assert.deepEqual(p, { id: null, studentId: A, termId: A, subjectId: null, title: "School garden", implementation: 2.5, reporting: null, dissemination: 3, forUneb: true });
  assert.equal(projectFormSchema.safeParse({ studentId: A, termId: A, title: "x", implementation: "4" }).success, false);
});
