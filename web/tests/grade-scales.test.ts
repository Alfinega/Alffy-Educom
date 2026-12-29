import { test } from "node:test";
import assert from "node:assert/strict";
import { bandsToText, checkScale, gradingFor, levelsChanged, parseBands, SCALE_TEMPLATES, scaleKey, withScale } from "../src/lib/grade-scales";
import { defaultSettings, gpa, gradeFor, promotionDecision } from "../src/lib/grading";
import { transcriptSummary, type TermLine } from "../src/lib/transcript";
import type { LevelScale } from "../src/db/schema";

/* Grade scales by class level (C-EDU-120). */

const g = defaultSettings.grading;
const a: LevelScale = { id: "a", name: "A-Level", passMark: 40, scale: SCALE_TEMPLATES[1].scale, levelIds: ["s5", "s6"] };

test("a school that sets no scales gets exactly what it had", () => {
  assert.equal(gradingFor(g, "s4"), g);
  assert.equal(gradingFor({ ...g, scales: [] }, "s4").scale, g.scale);
  assert.equal(gradingFor(g, undefined), g);
  assert.equal(scaleKey(g, "s4"), "");
});

test("a level with its own scale uses its bands and pass mark, the others don't", () => {
  const two = { ...g, scales: [a] };
  assert.equal(gradingFor(two, "s5").passMark, 40);
  assert.equal(gradeFor(36, gradingFor(two, "s5").scale)?.grade, "O");
  assert.equal(gradeFor(36, gradingFor(two, "s4").scale)?.grade, "F");
  assert.equal(gradingFor(two, "s4").passMark, 50);
  assert.equal(gpa([{ subjectName: "x", category: "core", weight: 1, total: 85 }], gradingFor(two, "s5").scale), 6);
  // Promotion counts a failed subject by the level's own pass mark.
  const scores = [{ subjectName: "Maths", category: "core" as const, weight: 1, total: 45 }, { subjectName: "Physics", category: "core" as const, weight: 1, total: 70 }];
  const st = { studentId: "1", name: "L" };
  assert.equal(promotionDecision(st, scores, defaultSettings, false).decision, "repeat");
  assert.equal(promotionDecision(st, scores, { ...defaultSettings, grading: gradingFor(two, "s5") }, false).decision, "promote");
});

test("a class level uses one scale at a time", () => {
  const list = withScale([a], { ...a, id: "b", name: "Cambridge", levelIds: ["s6"] });
  assert.deepEqual(list.map((x) => [x.id, x.levelIds]), [["a", ["s5"]], ["b", ["s6"]]]);
  assert.deepEqual(withScale(list, { ...a, levelIds: ["s5", "s6"] }).map((x) => x.levelIds), [["s5", "s6"], []]);
  assert.deepEqual(levelsChanged(g, { ...g, scales: [a] }, ["s4", "s5", "s6"]), ["s5", "s6"]);
  assert.deepEqual(levelsChanged({ ...g, scales: [a] }, { ...g, scales: [{ ...a, name: "New name" }] }, ["s5"]), []);
});

test("what a scale needs", () => {
  for (const t of SCALE_TEMPLATES) {
    const p = parseBands(bandsToText(t.scale));
    assert.ok("bands" in p);
    assert.deepEqual(checkScale({ name: t.name, passMark: t.passMark, bands: p.bands }), { scale: t.scale });
  }
  const ok = { name: "X", passMark: 50, bands: [{ grade: "P", min: 50, points: 1, remark: "" }, { grade: "F", min: 0, points: 0, remark: "" }] };
  assert.ok("scale" in checkScale(ok));
  const bad = [{ name: " " }, { passMark: 101 }, { passMark: NaN }, { bands: ok.bands.slice(0, 1) }, { bands: [ok.bands[0], { ...ok.bands[1], min: 1 }] }, { bands: [...ok.bands, { ...ok.bands[0], grade: "Q" }] }, { bands: [...ok.bands, { ...ok.bands[0], min: 60 }] }, { bands: [...ok.bands, { grade: "Z", min: 120, points: 1, remark: "" }] }];
  for (const b of bad) assert.ok("error" in checkScale({ ...ok, ...b }), JSON.stringify(b));
  for (const l of ["A", "A, x, 1, y", "A, 80", ", 80, 5"]) assert.ok("error" in parseBands(l), l);
});

test("no overall GPA across different scales", () => {
  const line = (yearId: string, gpaV: number, scale?: string): TermLine => ({ yearId, year: yearId, termName: "Term 1", termNumber: 1, className: "", average: 60, gpa: gpaV, position: 1, classSize: 1, scale, subjects: [] });
  const same = transcriptSummary([line("1", 3, ""), line("2", 4)], ["1", "2"]);
  assert.equal(same.gpa, 3.5); assert.equal(same.mixedScales, false);
  const mixed = transcriptSummary([line("1", 3, ""), line("2", 5, "a")], ["1", "2"]);
  assert.equal(mixed.gpa, null); assert.equal(mixed.mixedScales, true); assert.equal(mixed.average, 60);
  assert.deepEqual(mixed.years.map((y) => y.gpa), [3, 5]);
});
