import { test } from "node:test";
import assert from "node:assert/strict";
import { completeness, dueReminders, packRows, packSheets, unebSettings, upcomingDeadlines } from "../src/lib/uneb-pack";
import { unebSettingsFormSchema, unebUnlockSchema } from "../../brain/src/schemas";

const subjects = [{ id: "eng", name: "English", code: "ENG", unebCode: "112" }, { id: "agr", name: "Agriculture", code: "AGR", unebCode: null }];
const cand = (id: string, takes: string[], extra: Partial<{ indexNo: string | null; lin: string | null }> = {}) =>
  ({ id, name: `Learner ${id}`, no: id, indexNo: "U0001/001", lin: "LIN1", takes: new Set(takes), ...extra });

test("settings default to S3 all terms and S4 terms 1 and 2", () => {
  assert.deepEqual(unebSettings(undefined), { termsS3: [1, 2, 3], termsS4: [1, 2], deadlines: [] });
  assert.deepEqual(unebSettings({ termsS4: [2], termsS3: [], deadlines: [] }).termsS4, [2]);
});

test("pack rows: averages per counted term and overall, from published sheets only; gaps listed", () => {
  const rows = packRows({
    candidates: [cand("a", ["eng", "agr"]), cand("b", ["eng"], { indexNo: null, lin: null })],
    subjects, terms: [1, 2],
    scores: [
      { studentId: "a", subjectId: "eng", term: 1, score: 2 }, { studentId: "a", subjectId: "eng", term: 1, score: 3 },
      { studentId: "a", subjectId: "eng", term: 2, score: 1 }, { studentId: "a", subjectId: "agr", term: 1, score: 2.4 },
      { studentId: "a", subjectId: "agr", term: 2, score: 3 }, // agr term 2 not published: ignored
      { studentId: "b", subjectId: "eng", term: 1, score: 1.5 },
    ],
    published: new Set(["eng|1", "eng|2", "agr|1"]),
    projects: new Map([["a", { title: "Garden", score: 2.5 }], ["b", { title: "Survey", score: null }]]),
  });
  const a = rows[0];
  const eng = a.cells.find((c) => c.subjectId === "eng")!;
  assert.deepEqual(eng.byTerm, { 1: 2.5, 2: 1 });
  assert.equal(eng.aoi, 2);
  const agr = a.cells.find((c) => c.subjectId === "agr")!;
  assert.deepEqual(agr.missingTerms, [2]);
  assert.equal(agr.aoi, 2.4);
  assert.deepEqual(a.problems, ["Agriculture: no published score for term 2"]);
  const b = rows[1];
  assert.equal(b.cells.length, 1); // doesn't sit Agriculture
  assert.deepEqual(b.problems, ["No UNEB index number", "No LIN", "English: no published score for term 2", "UNEB project has no score"]);
  const c = completeness(rows);
  assert.deepEqual([c.total, c.complete, c.incomplete.length], [2, 0, 2]);
});

test("Excel sheets: scores per candidate and subject with UNEB code, candidates with subjects sat, gaps", () => {
  const rows = packRows({
    candidates: [cand("a", ["eng", "agr"]), cand("b", ["eng"], { lin: null })], subjects, terms: [1],
    scores: [{ studentId: "a", subjectId: "eng", term: 1, score: 2.25 }, { studentId: "a", subjectId: "agr", term: 1, score: 3 }, { studentId: "b", subjectId: "eng", term: 1, score: 2 }],
    published: new Set(["eng|1", "agr|1"]), projects: new Map([["a", { title: "Garden, phase 1", score: 2.5 }]]),
  });
  const t = packSheets(rows, subjects, [1], "U0001");
  assert.deepEqual(t.scores[0], ["Centre number", "Index number", "LIN", "Candidate name", "Subject code", "Subject", "Term 1 average", "AOI average (0-3)", "Project title", "Project score (0-3)", "Complete"]);
  assert.deepEqual(t.scores[1], ["U0001", "U0001/001", "LIN1", "Learner a", "112", "English", 2.3, 2.3, "Garden, phase 1", 2.5, "Yes"]);
  assert.deepEqual(t.scores[2].slice(4, 8), ["AGR", "Agriculture", 3, 3]);
  assert.deepEqual(t.scores[3].slice(3, 11), ["Learner b", "112", "English", 2, 2, null, null, "No"]);
  assert.deepEqual(t.candidates[1].slice(3), ["Learner a", "a", "112, AGR", 2]);
  assert.deepEqual(t.gaps, [["Candidate name", "Index number", "What is missing"], ["Learner b", "U0001/001", "No LIN; No project marked for UNEB"]]);
});

test("deadlines: days left, past ones dropped, reminders at 14, 7 and 1 days", () => {
  const d = [{ label: "Scores", date: "2027-05-22" }, { label: "Old", date: "2026-09-11" }, { label: "Projects", date: "2027-05-09" }];
  assert.deepEqual(upcomingDeadlines(d, "2027-05-08").map((x) => [x.label, x.daysLeft]), [["Projects", 1], ["Scores", 14]]);
  assert.deepEqual(dueReminders(d, "2027-05-08").map((x) => x.label), ["Projects", "Scores"]);
  assert.deepEqual(dueReminders(d, "2027-05-10").map((x) => x.label), []);
  assert.deepEqual(dueReminders(d, "2027-05-15").map((x) => x.label), ["Scores"]);
});

test("settings form: ticked terms, deadlines sorted, a deadline needs a name and a date", () => {
  const v = unebSettingsFormSchema.parse({ s3_1: "on", s3_2: "on", s4_2: "on", dl_0: "Scores", dd_0: "2027-05-22", dl_1: "Projects", dd_1: "2027-05-09", dl_2: "", dd_2: "" });
  assert.deepEqual(v, { termsS3: [1, 2], termsS4: [2], deadlines: [{ label: "Projects", date: "2027-05-09" }, { label: "Scores", date: "2027-05-22" }] });
  const bad = unebSettingsFormSchema.safeParse({ s3_1: "on", dl_0: "Scores", dd_1: "2027-01-01" });
  assert.equal(bad.success, false);
  assert.deepEqual(bad.error!.issues.map((i) => i.message).sort(), ["Give the deadline a name", "Pick a date for \"Scores\"", "Tick at least one S4 term"]);
  assert.equal(unebUnlockSchema.safeParse({ id: "0b9f5c2e-1a7d-4c3e-9f7a-2d4b6e8a1c3f", reason: "short" }).success, false);
});
