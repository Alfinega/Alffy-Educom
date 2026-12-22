import { test } from "node:test";
import assert from "node:assert/strict";
import { monthlyParts, nextPart, partsState } from "../src/lib/billing-cycles";

test("a term from February to April is paid in three monthly parts", () => {
  assert.deepEqual(monthlyParts(1_000_000, "2027-02-05", "2027-04-30"), [
    { seq: 1, dueOn: "2027-02-05", amount: 333_333 }, { seq: 2, dueOn: "2027-03-05", amount: 333_333 }, { seq: 3, dueOn: "2027-04-05", amount: 333_334 },
  ]);
});

test("parts are at least two and at most four, and the 31st becomes the month's last day", () => {
  assert.equal(monthlyParts(900, "2027-04-20", "2027-04-30").length, 2);
  assert.equal(monthlyParts(900, "2027-01-10", "2027-08-30").length, 4);
  assert.deepEqual(monthlyParts(600, "2027-01-31", "2027-03-31").map((p) => p.dueOn), ["2027-01-31", "2027-02-28", "2027-03-31"]);
  assert.deepEqual(monthlyParts(0, "2027-01-31", "2027-03-31"), []);
});

test("payments go to the earliest part first, and a past part still owed is late", () => {
  const s = partsState(monthlyParts(900, "2027-02-05", "2027-04-30"), 400, "2027-03-10");
  assert.deepEqual(s.map((p) => [p.paid, p.owed, p.late]), [[300, 0, false], [100, 200, true], [0, 300, false]]);
  assert.equal(nextPart(s)?.seq, 2);
  assert.equal(nextPart(partsState(monthlyParts(900, "2027-02-05", "2027-04-30"), 900, "2027-05-01")), null);
});
