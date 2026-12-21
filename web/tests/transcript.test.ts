import { test } from "node:test";
import assert from "node:assert/strict";
import { transcriptSummary, type TermLine } from "../src/lib/transcript";

const line = (yearId: string, year: string, n: number, average: number | null, gpa: number | null): TermLine => ({
  yearId, year, termName: `Term ${n}`, termNumber: n, className: `S${yearId === "y1" ? 1 : 2} East`, average, gpa, position: null, classSize: 40, subjects: [],
});

test("years come oldest first with their terms in order and their own averages", () => {
  const t = transcriptSummary([line("y2", "2026", 1, 70, 3), line("y1", "2025", 2, 60, 2.5), line("y1", "2025", 1, 50, 2)], ["y1", "y2"]);
  assert.deepEqual(t.years.map((y) => y.year), ["2025", "2026"]);
  assert.deepEqual(t.years[0].terms.map((x) => x.termNumber), [1, 2]);
  assert.equal(t.years[0].average, 55);
  assert.equal(t.years[0].gpa, 2.25);
  assert.equal(t.years[1].className, "S2 East");
  assert.equal(t.average, 60);
  assert.equal(t.gpa, 2.5);
  assert.equal(t.termsWithResults, 3);
});

test("terms without published results stay listed but don't drag the averages down", () => {
  const t = transcriptSummary([line("y1", "2025", 1, 80, 4), line("y1", "2025", 2, null, null)], ["y1"]);
  assert.equal(t.years[0].terms.length, 2);
  assert.equal(t.years[0].average, 80);
  assert.equal(t.average, 80);
  assert.equal(t.termsWithResults, 1);
});

test("no results at all gives empty figures, and years with no terms are dropped", () => {
  const t = transcriptSummary([], ["y1", "y2"]);
  assert.deepEqual(t.years, []);
  assert.equal(t.average, null);
  assert.equal(t.gpa, null);
});
