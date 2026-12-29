import assert from "node:assert/strict";
import { test } from "node:test";
import { courseworkFrom, shares, testProblem } from "../src/lib/class-tests";
import { checkMarks, EXAM } from "../src/lib/marks-sheet";

const T = [{ id: "a", maxMark: 40, weight: 10 }, { id: "b", maxMark: 100, weight: 20 }, { id: "c", maxMark: 25, weight: 10 }];

test("coursework is the weighted average of the tests, each out of its own mark", () => {
  assert.equal(courseworkFrom(T, { a: 20, b: 80, c: 25 }), 77.5); // 50%×10 + 80%×20 + 100%×10, over 40
  assert.equal(courseworkFrom(T, { a: 40, b: 100, c: 25 }), 100);
  assert.equal(courseworkFrom(T, {}), null);
});
test("a missed test is left out, a nought counts", () => {
  assert.equal(courseworkFrom(T, { a: 20, b: null }), 50);
  assert.equal(courseworkFrom(T, { a: 20, b: 0 }), 16.67);
});
test("typed coursework kept as the only test gives the same mark back", () => {
  for (const n of [0, 33.33, 66.67, 59.5, 99.99, 100, 1.005 * 10]) { const m = Math.round(n * 100) / 100; assert.equal(courseworkFrom([{ id: "x", maxMark: 100, weight: 7 }], { x: m }), m); }
});
test("shares add up to 100", () => {
  for (const w of [[1, 1, 1], [10, 20, 10], [7, 13, 29, 3], [1], [100, 1, 1]]) assert.equal([...shares(w.map((weight, i) => ({ id: String(i), weight }))).values()].reduce((a, b) => a + b, 0), 100);
});
test("a test's name, mark and weight are checked", () => {
  const ok = { name: "Test 1", maxMark: 40, weight: 10, takenOn: null };
  assert.equal(testProblem(ok, []), null);
  assert.equal(testProblem({ ...ok, name: "Jaribio la 1" }, [{ name: "Test 1" }]), null);
  for (const bad of [{ name: " " }, { name: "Exam" }, { name: "coursework" }, { name: "Paper 1/2" }, { name: "x".repeat(41) }, { maxMark: 0 }, { maxMark: 12.5 }, { weight: 0 }, { weight: 101 }, { takenOn: "3 May" }]) assert.ok(testProblem({ ...ok, ...bad }, []), JSON.stringify(bad));
  assert.match(testProblem({ ...ok, name: "test-1" }, [{ name: "Test 1" }])!, /already/);
});
test("an Excel sheet has a column for each test, marked out of its own mark", () => {
  const cols = [{ key: "a", label: "Test 1", max: 40 }, { key: "b", label: "Test 2", max: 100 }, EXAM];
  const l = [{ id: "s1", admissionNo: "A1", studentNo: "S1", firstName: "Ann", lastName: "Ode" }];
  assert.deepEqual(checkMarks([["Admission no.", "Name", "Test 1 /40", "Test 2 /100", "Exam /100"], ["A1", "Ode Ann", 38, null, 71]], l, cols).marks, [{ studentId: "s1", line: 2, marks: { a: 38, exam: 71 } }]);
  assert.match(checkMarks([["Admission no.", "Test 1 /40"], ["A1", 41]], l, cols).problems[0].message, /between 0 and 40/);
  assert.match(checkMarks([["Admission no.", "Test 1 /50"], ["A1", 41]], l, cols).problems[0].message, /out of 40 in EDUCOM/);
  assert.match(checkMarks([["Admission no.", "Coursework"], ["A1", 41]], l, cols).problems[0].message, /no marks column/);
});
