import { test } from "node:test";
import assert from "node:assert/strict";
import { electivesFormSchema, outcomeFormSchema, topicFormSchema } from "../../brain/src/schemas";
import { SHEET_COLUMNS, checkSheet, exportRows, parseKinds, templateRows, type Cell } from "../src/lib/curriculum-sheet";
import { electiveCheck, electiveLevels, isExamYear } from "../src/lib/curriculum";

const subjects = [
  { id: "sub-eng", code: "ENG", unebCode: "112" },
  { id: "sub-bio", code: "BIO", unebCode: null },
];
const levels = [{ id: "lv-s1", name: "S1" }, { id: "lv-s2", name: "S2" }];
const H = [...SHEET_COLUMNS] as Cell[];
const row = (o: Partial<Record<(typeof SHEET_COLUMNS)[number], Cell>>): Cell[] =>
  SHEET_COLUMNS.map((c) => o[c] ?? ({ "Subject code": "ENG", Class: "S1", Term: 1, Theme: "Listening", Topic: "Greetings", Competency: "Greets people politely", Periods: 6, "Sub-topic": "", "Learning outcome": "Uses greetings", "Outcome type": "k, s" } as Record<string, Cell>)[c]);

test("outcome types accept letters, words and mixed separators, and report unknown ones", () => {
  assert.deepEqual(parseKinds("k, u"), { kinds: ["k", "u"], bad: [] });
  assert.deepEqual(parseKinds("S/GS; v"), { kinds: ["s", "v", "gs"], bad: [] });
  assert.deepEqual(parseKinds("Knowledge, generic skills"), { kinds: ["k", "gs"], bad: [] });
  assert.deepEqual(parseKinds(""), { kinds: [], bad: [] });
  assert.deepEqual(parseKinds("k, x"), { kinds: ["k"], bad: ["x"] });
});

test("rows of one topic become one topic with its outcomes; subject by school or UNEB code, class with spaces", () => {
  const r = checkSheet([H,
    row({}),
    row({ "Subject code": "112", Class: "S 1", "Learning outcome": "Responds to greetings", "Outcome type": "u" }),
    row({ "Subject code": "bio", Class: "S2", Term: "Term 2", Topic: "Cells", Competency: "Knows cells", Periods: "", "Learning outcome": "Names cell parts", "Outcome type": "" }),
  ], subjects, levels);
  assert.deepEqual(r.errors, []);
  assert.equal(r.topics.length, 2);
  assert.equal(r.outcomeCount, 3);
  const [eng, bio] = r.topics;
  assert.equal(eng.subjectId, "sub-eng");
  assert.equal(eng.outcomes.length, 2);
  assert.deepEqual(eng.outcomes[1].kinds, ["u"]);
  assert.equal(bio.term, 2);
  assert.equal(bio.periods, null);
  assert.equal(bio.levelId, "lv-s2");
});

test("bad rows are reported by spreadsheet row number and nothing else is lost", () => {
  const r = checkSheet([H,
    row({ "Subject code": "XYZ" }),
    row({ Term: 4, Periods: 0 }),
    row({}),
    row({}),
    row({ "Outcome type": "zz", "Learning outcome": "Third" }),
  ], subjects, levels);
  assert.deepEqual(r.errors.map((e) => e.line), [2, 3, 5, 6]);
  assert.match(r.errors[0].message, /no subject with the code "XYZ"/);
  assert.match(r.errors[1].message, /term must be 1, 2 or 3/);
  assert.match(r.errors[1].message, /periods must be/);
  assert.match(r.errors[2].message, /already listed/);
  assert.match(r.errors[3].message, /unknown outcome type/);
  assert.equal(r.topics.length, 1);
});

test("a topic whose competency differs between rows is an error", () => {
  const r = checkSheet([H, row({}), row({ Competency: "Different", "Learning outcome": "Second" })], subjects, levels);
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].line, 3);
  assert.match(r.errors[0].message, /different competency on line 2/);
});

test("missing columns, empty sheets and blank rows", () => {
  assert.match(checkSheet([["Subject code", "Class"]], subjects, levels).errors[0].message, /must have the columns Term, Topic, Competency, Learning outcome/);
  assert.match(checkSheet([H], subjects, levels).errors[0].message, /no rows/);
  const blank = checkSheet([H, [null, "", "  "], row({})], subjects, levels);
  assert.deepEqual(blank.errors, []);
  assert.equal(blank.topics.length, 1);
});

test("the template's example rows are skipped, so the template imports as empty", () => {
  const t = templateRows({ subjectCode: "ENG", level: "S1" });
  assert.deepEqual(t[0], [...SHEET_COLUMNS]);
  const r = checkSheet(t, subjects, levels);
  assert.equal(r.topics.length, 0);
  assert.match(r.errors[0].message, /no rows/);
});

test("an export reads back as the same topics", () => {
  const rows = exportRows([
    { subjectCode: "ENG", level: "S1", term: 1, theme: "Listening", title: "Greetings", competency: "Greets people politely", periods: 6, outcomes: [
      { subtopic: "Formal", text: "Uses greetings", kinds: ["k", "s"] }, { subtopic: null, text: "Responds to greetings", kinds: [] }] },
    { subjectCode: "BIO", level: "S2", term: 3, theme: null, title: "Cells", competency: "Knows cells", periods: null, outcomes: [] },
  ]);
  assert.equal(rows.length, 4, "header, two outcomes, and one row for the topic with none");
  const r = checkSheet(rows, subjects, levels);
  // The outcome-less topic has an empty learning outcome, which the import refuses: say so rather than import half a topic.
  assert.deepEqual(r.errors.map((e) => e.line), [4]);
  assert.equal(r.topics[0].outcomes[0].subtopic, "Formal");
  assert.deepEqual(r.topics[0].outcomes[0].kinds, ["k", "s"]);
});

test("S3 and S4 electives: 1 or 2 from an elective group, never a compulsory subject", () => {
  const ag = { id: "a", name: "Agriculture", lscCompulsoryUpper: false, lscElectiveGroup: "practical" };
  const fr = { id: "f", name: "French", lscCompulsoryUpper: false, lscElectiveGroup: "language" };
  const ict = { id: "i", name: "ICT", lscCompulsoryUpper: false, lscElectiveGroup: "practical" };
  const eng = { id: "e", name: "English", lscCompulsoryUpper: true, lscElectiveGroup: null };
  const kis = { id: "k", name: "Kiswahili", lscCompulsoryUpper: false, lscElectiveGroup: null };
  assert.deepEqual(electiveCheck([ag], 7), {});
  assert.deepEqual(electiveCheck([ag, fr], 7), {});
  assert.deepEqual(electiveCheck([], 7), {}, "no choice clears");
  assert.match(electiveCheck([ag, fr, ict], 7).error!, /at most 2/);
  assert.match(electiveCheck([eng], 7).error!, /English is not an S3 and S4 elective/);
  assert.match(electiveCheck([kis, eng], 7).error!, /Kiswahili, English are not/);
  assert.match(electiveCheck([ag], 5).warning!, /6 subjects; UNEB expects 8 or 9/);
});

test("S3 and S4 are the last two O-Level classes; S4 is the exam year", () => {
  const o = [{ id: "s3", sortOrder: 3 }, { id: "s1", sortOrder: 1 }, { id: "s4", sortOrder: 4 }, { id: "s2", sortOrder: 2 }];
  assert.deepEqual(electiveLevels(o).map((l) => l.id), ["s3", "s4"]);
  assert.equal(isExamYear("s4", o), true);
  assert.equal(isExamYear("s3", o), false);
  assert.equal(isExamYear("s4", []), false);
});

test("topic, outcome and elective forms go through the shared Zod schemas", () => {
  const id = "0b9f5c2e-1a7d-4c3e-9f7a-2d4b6e8a1c3f";
  const t = topicFormSchema.parse({ id: "", subjectId: id, levelId: id, term: "2", theme: "", title: " Cells ", competency: "Knows cells", periods: "" });
  assert.deepEqual(t, { id: null, subjectId: id, levelId: id, term: 2, theme: null, title: "Cells", competency: "Knows cells", periods: null });
  assert.throws(() => topicFormSchema.parse({ subjectId: id, levelId: id, term: "4", title: "x", competency: "y" }));
  assert.throws(() => topicFormSchema.parse({ subjectId: id, levelId: id, term: "1", title: "x", competency: "y", periods: "500" }));
  const o = outcomeFormSchema.parse({ topicId: id, subtopic: "", text: "Names parts", kind_k: "on", kind_gs: "on" });
  assert.deepEqual(o, { topicId: id, subtopic: null, text: "Names parts", kinds: ["k", "gs"] });
  const e = electivesFormSchema.parse({ studentId: id, reason: "", [`subject_${id}`]: "on", other: "x" });
  assert.deepEqual(e, { studentId: id, reason: null, subjectIds: [id] });
  assert.throws(() => electivesFormSchema.parse({ studentId: id, "subject_not-a-uuid": "on" }));
});
