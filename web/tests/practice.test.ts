import { test } from "node:test";
import assert from "node:assert/strict";
import { kampalaDay, monthStart, monthlySolved, practicePoints, publicName, rankBoard, streak } from "../src/lib/practice-rules";

/* Subject practice (C-EDU-118). */

test("points: more for right the first time, some after a miss, none for a wrong answer", () => {
  assert.deepEqual([practicePoints(true, false), practicePoints(true, true), practicePoints(false, false), practicePoints(false, true)], [10, 5, 0, 0]);
});

test("board: first name and one initial, ties go to whoever got there first", () => {
  assert.equal(publicName("Aisha Namuli Nakato"), "Aisha N.");
  assert.equal(publicName("  Musa "), "Musa");
  const r = rankBoard([{ id: "a", points: 10, solved: 1, last: 5 }, { id: "b", points: 30, solved: 1, last: 9 }, { id: "c", points: 10, solved: 1, last: 2 }]);
  assert.deepEqual(r.map((x) => [x.id, x.place]), [["b", 1], ["c", 2], ["a", 3]]);
});

test("streak and months follow the Kampala day", () => {
  assert.equal(kampalaDay(new Date("2026-12-28T21:30:00Z")), "2026-12-29");
  assert.deepEqual(streak(["2026-12-27", "2026-12-28"], "2026-12-29"), { now: 2, best: 2, today: false });
  assert.deepEqual(streak(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-29"], "2026-12-29"), { now: 1, best: 3, today: true });
  assert.equal(streak(["2026-12-27"], "2026-12-29").now, 0);
  assert.equal(monthStart("2026-12-29").toISOString(), "2026-11-30T21:00:00.000Z");
  const m = monthlySolved([{ solvedAt: new Date("2026-12-31T21:30:00Z") }, { solvedAt: new Date("2026-08-01T00:00:00Z") }, { solvedAt: new Date("2025-01-01T00:00:00Z") }], "2027-01-02");
  assert.deepEqual(m.map((x) => [x.month, x.solved]), [["2026-08", 1], ["2026-09", 0], ["2026-10", 0], ["2026-11", 0], ["2026-12", 0], ["2027-01", 1]]);
});
