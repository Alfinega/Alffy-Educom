import { test } from "node:test";
import assert from "node:assert/strict";
import { weightedTotal, gradeFor, weightedAverage, rank, promotionDecision, defaultSettings, gpa } from "../src/lib/grading";
import { addWorkingDays, isoDate } from "../src/lib/money";

const scale = defaultSettings.grading.scale;

test("weighted total uses coursework weight", () => {
  assert.equal(weightedTotal(80, 60, 30), 66);
  assert.equal(weightedTotal(null, 70, 30), 49);
  assert.equal(weightedTotal(null, null, 30), null);
});

test("grade bands", () => {
  assert.equal(gradeFor(80, scale)?.grade, "A");
  assert.equal(gradeFor(79.9, scale)?.grade, "B");
  assert.equal(gradeFor(0, scale)?.grade, "F");
});

test("weighted average ignores extra-curricular and missing", () => {
  assert.equal(weightedAverage([
    { subjectName: "Maths", category: "core", weight: 2, total: 90 },
    { subjectName: "Art", category: "elective", weight: 1, total: 60 },
    { subjectName: "Games", category: "extra", weight: 1, total: 10 },
    { subjectName: "CRE", category: "core", weight: 1, total: null },
  ]), 80);
  assert.equal(gpa([{ subjectName: "M", category: "core", weight: 1, total: 85 }], scale), 5);
});

test("competition ranking", () => {
  const r = rank([{ average: 70 }, { average: 90 }, { average: 70 }, { average: null }, { average: 50 }]);
  assert.deepEqual(r.map((x) => x.position), [2, 1, 2, null, 4]);
});

test("promotion rules", () => {
  const s = { studentId: "1", name: "A" };
  const pass = promotionDecision(s, [
    { subjectName: "Maths", category: "core", weight: 1, total: 85 },
    { subjectName: "English", category: "core", weight: 1, total: 82 },
  ], defaultSettings, false);
  assert.equal(pass.decision, "promote");
  assert.equal(pass.distinction, true);

  const coreFail = promotionDecision(s, [
    { subjectName: "Maths", category: "core", weight: 1, total: 40 },
    { subjectName: "English", category: "core", weight: 1, total: 90 },
    { subjectName: "Art", category: "elective", weight: 1, total: 90 },
  ], defaultSettings, false);
  assert.equal(coreFail.decision, "repeat");
  assert.deepEqual(coreFail.failedCore, ["Maths"]);

  const grad = promotionDecision(s, [{ subjectName: "Maths", category: "core", weight: 1, total: 60 }], defaultSettings, true);
  assert.equal(grad.decision, "graduate");
  assert.equal(promotionDecision(s, [], defaultSettings, false).decision, "no_results");
});

test("carry-over policy promotes with carried subjects", () => {
  const s = { studentId: "1", name: "A" };
  const base = { ...defaultSettings, promotion: { ...defaultSettings.promotion, maxFailedSubjects: 0, minAverage: 50, coreMustPass: true } };
  const subjects = [
    { subjectName: "Maths", category: "core" as const, weight: 1, total: 80 },
    { subjectName: "Art", category: "elective" as const, weight: 1, total: 30 },
    { subjectName: "Music", category: "elective" as const, weight: 1, total: 85 },
  ];
  assert.equal(promotionDecision(s, subjects, base, false).decision, "repeat");
  const carry = { ...base, promotion: { ...base.promotion, carryOverMax: 1 } };
  const r = promotionDecision(s, subjects, carry, false);
  assert.equal(r.decision, "promote");
  assert.deepEqual(r.carried, ["Art"]);
  // Never at the final level, never past the limit, never a failed core subject.
  assert.equal(promotionDecision(s, subjects, carry, true).decision, "repeat");
  const two = [...subjects, { subjectName: "Drama", category: "elective" as const, weight: 1, total: 20 }];
  assert.equal(promotionDecision(s, [...two, { subjectName: "PE", category: "elective" as const, weight: 1, total: 99 }, { subjectName: "ICT", category: "elective" as const, weight: 1, total: 99 }], carry, false).decision, "repeat");
  const core = [{ subjectName: "Maths", category: "core" as const, weight: 1, total: 40 }, { subjectName: "Music", category: "elective" as const, weight: 1, total: 95 }];
  assert.equal(promotionDecision(s, core, carry, false).decision, "repeat");
  // A plain pass carries nothing.
  assert.equal(promotionDecision(s, [subjects[0], subjects[2]], carry, false).carried, undefined);
});

test("working days skip weekends", () => {
  assert.equal(isoDate(addWorkingDays(new Date("2026-12-11T10:00:00Z"), 1)), "2026-12-14"); // Fri -> Mon
  assert.equal(isoDate(addWorkingDays(new Date("2026-12-14T10:00:00Z"), 1)), "2026-12-15");
});

import { applicationSchema } from "../src/lib/validation";
test("Ugandan phone numbers are normalised", () => {
  const base = { student: { firstName: "A", lastName: "B", gender: "female", dateOfBirth: "2013-01-01", nationality: "Ugandan" }, academic: { levelId: "8f1f7a0e-2b3c-4d5e-8f6a-7b8c9d0e1f2a" }, documents: { birthCertificate: true, reportCard: true, photo: true }, notes: {} };
  const ok = applicationSchema.parse({ ...base, guardian: { name: "C", relationship: "Mother", phone: "0772 123 456" } });
  assert.equal(ok.guardian.phone, "+256772123456");
  assert.equal(applicationSchema.safeParse({ ...base, guardian: { name: "C", relationship: "Mother", phone: "12345" } }).success, false);
});
