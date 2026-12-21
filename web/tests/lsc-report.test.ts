import { test } from "node:test";
import assert from "node:assert/strict";
import { attendanceLine, initials, subjectBlocks, unebGradeLabel, unebWarnings, yearSummary } from "../src/lib/lsc-report";
import { unebResultsFormSchema } from "../../brain/src/schemas";

const sub = (id: string, name: string) => ({ id, name, code: name.slice(0, 3).toUpperCase() });
const topic = (id: string, subjectId: string, title: string, sortOrder = 0) => ({ id, subjectId, title, competency: `Can ${title.toLowerCase()}`, sortOrder });
const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const L1 = "33333333-3333-4333-8333-333333333333";
const L2 = "44444444-4444-4444-8444-444444444444";

test("initials come from each part of the name", () => {
  assert.equal(initials("Grace Nakato"), "G.N.");
  assert.equal(initials("  okello  "), "O.");
  assert.equal(initials(null), "");
});

test("subject blocks: subjects by name, topics in syllabus order, averages of scored topics only, notes and initials", () => {
  const blocks = subjectBlocks({
    subjects: [sub("eng", "English"), sub("bio", "Biology")],
    topics: [topic("t2", "eng", "Writing", 2), topic("t1", "eng", "Reading", 1), topic("t3", "bio", "Cells")],
    scores: new Map([["t1", 2.1], ["t2", 2.9]]),
    notes: [{ subjectId: "eng", genericSkills: "Works well with others", remark: "Good term", endOfYear: null }],
    teacher: new Map([["eng", "Grace Nakato"]]),
  });
  assert.deepEqual(blocks.map((b) => b.name), ["Biology", "English"]);
  const eng = blocks[1];
  assert.deepEqual(eng.topics.map((t) => [t.title, t.score, t.descriptor?.label]), [["Reading", 2.1, "Moderate"], ["Writing", 2.9, "Outstanding"]]);
  assert.equal(eng.average, 2.5);
  assert.equal(eng.descriptor?.label, "Outstanding");
  assert.equal(eng.genericSkills, "Works well with others");
  assert.equal(eng.initials, "G.N.");
  assert.equal(blocks[0].average, null);
  assert.equal(blocks[0].topics[0].descriptor, null);
});

test("year summary: coursework average with the end-of-year score at the school's weight; incomplete without it", () => {
  const rows = yearSummary([sub("eng", "English"), sub("bio", "Biology"), sub("art", "Art")],
    [{ subjectId: "eng", score: 2 }, { subjectId: "eng", score: 3 }, { subjectId: "bio", score: 1.2 }],
    new Map([["eng", 2]]), 20);
  assert.deepEqual(rows.map((r) => r.name), ["Biology", "English"]); // Art has nothing, so it's left out
  const eng = rows[1];
  assert.equal(eng.coursework, 2.5);
  assert.equal(eng.level, 2.1); // 2.5 × 0.2 + 2 × 0.8
  assert.equal(eng.complete, true);
  assert.equal(eng.descriptor?.label, "Moderate");
  assert.equal(rows[0].complete, false);
  assert.equal(rows[0].level, 1.2);
  assert.equal(rows[0].descriptor?.label, "Basic");
});

test("attendance line counts late days as present and says nothing when no day was marked", () => {
  assert.equal(attendanceLine({ present: 50, late: 3, absent: 2, excused: 1 }), "53 of 56 days present (3 late), 2 absent, 1 excused");
  assert.equal(attendanceLine({ present: 0, late: 0, absent: 0, excused: 0 }), null);
});

test("UNEB warnings flag what UNEB wouldn't award, without changing anything", () => {
  const g = (grade: string) => ({ subjectId: grade, code: "X", name: "X", grade });
  assert.deepEqual(unebWarnings({ result: 1, projectGrade: "B", grades: [g("A"), g("C")] }, 2), []);
  assert.match(unebWarnings({ result: 1, projectGrade: null, grades: [g("A")] }, 1)[0], /no project grade/);
  assert.match(unebWarnings({ result: 1, projectGrade: "E", grades: [g("E"), g("E")] }, 2)[0], /Result 3/);
  assert.match(unebWarnings({ result: null, projectGrade: "C", grades: [] }, 8)[0], /No result/);
  assert.match(unebWarnings({ result: 2, projectGrade: null, grades: [g("D")] }, 8)[0], /1 of the 8/);
  assert.equal(unebGradeLabel("C"), "Satisfactory");
  assert.equal(unebGradeLabel("F"), null);
});

test("UNEB results form: grades, project grade and result per learner; blanks are not recorded; bad values refused", () => {
  const ok = unebResultsFormSchema.parse({
    yearId: S1, streamId: S2,
    [`g:${L1}:${S1}`]: "a", [`g:${L1}:${S2}`]: "", [`p:${L1}`]: "B", [`r:${L1}`]: "1",
    [`g:${L2}:${S1}`]: "", [`p:${L2}`]: "", [`r:${L2}`]: "",
    other: "ignored",
  });
  const l1 = ok.rows.find((r) => r.studentId === L1)!;
  assert.deepEqual(l1.grades, [{ subjectId: S1, grade: "A" }]);
  assert.equal(l1.projectGrade, "B");
  assert.equal(l1.result, 1);
  const l2 = ok.rows.find((r) => r.studentId === L2)!;
  assert.deepEqual([l2.grades, l2.projectGrade, l2.result], [[], null, null]);
  const bad = unebResultsFormSchema.safeParse({ yearId: S1, streamId: S2, [`g:${L1}:${S1}`]: "F", [`r:${L1}`]: "4" });
  assert.equal(bad.success, false);
  assert.deepEqual(bad.error!.issues.map((i) => i.message).sort(), ["Grades are A to E", "Result is 1, 2 or 3"]);
});
