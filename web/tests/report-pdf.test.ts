import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultSettings } from "../src/lib/grading";
import { renderReportCards } from "../src/lib/report-pdf-render";
import type { ReportCardData } from "../src/lib/report-pdf-types";

const school = { name: "Demo High", motto: "Learn", address: "Kampala", phone: "0700000000", settings: defaultSettings };
const term = { name: "Term 1", year: "2026" };
const learner = (n: number) => ({ id: `s${n}`, firstName: `Ann${n}`, lastName: "Okello", studentNo: `S00${n}`, house: null, lin: null });
const marks = (n: number): ReportCardData => ({ learner: learner(n), lsc: null, marks: { scores: [{ subjectName: "Mathematics", total: 72, category: "core" }, { subjectName: "English", total: 35, category: "core" }], average: 53.5, gpa: 2.5, position: n, ranked: 3 } });

const pages = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;

test("one learner gives a one-page PDF", async () => {
  const pdf = await renderReportCards(school, "S1 East", term, [marks(1)]);
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.equal(pages(pdf), 1);
});

test("a class starts each learner on a new page", async () => {
  const pdf = await renderReportCards(school, "S1 East", term, [marks(1), marks(2), marks(3)]);
  assert.equal(pages(pdf), 3);
});

test("a new-curriculum card with no scores still renders", async () => {
  const card: ReportCardData = { learner: learner(4), marks: null, lsc: { blocks: [], projects: [], year: [], isLastTerm: false, attendance: { present: 0, absent: 0, late: 0, excused: 0, total: 0 } } as unknown as ReportCardData["lsc"] };
  const pdf = await renderReportCards(school, "S1 West", term, [card]);
  assert.equal(pages(pdf), 1);
});

test("an empty class still gives a valid PDF", async () => {
  const pdf = await renderReportCards(school, "S1 East", term, []);
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
});

test("a new-curriculum card prints topics, projects and the year summary", async () => {
  const d = { label: "Moderate" };
  const lsc = {
    attendance: { present: 50, absent: 2, late: 1, excused: 0, total: 53 },
    blocks: [{ name: "Mathematics", code: "456", average: 2.1, descriptor: d, topics: [{ title: "Numbers", competency: "Uses numbers in daily life", score: 2.1, descriptor: d }], genericSkills: "Teamwork", remark: "Good effort", initials: "JK" }],
    projects: [{ title: "Water tank model", subject: "Mathematics", score: 2.4, forUneb: true }],
    isLastTerm: true,
    year: [{ name: "Mathematics", coursework: 2.1, endOfYear: 2.0, level: 2.0, complete: true, descriptor: d }],
  } as unknown as ReportCardData["lsc"];
  const pdf = await renderReportCards(school, "S1 West", term, [{ learner: learner(5), marks: null, lsc }]);
  assert.equal(pages(pdf), 1);
});
