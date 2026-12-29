import { test } from "node:test";
import assert from "node:assert/strict";
import { certificateNo, courseRefusal, joinRefusal, opensAt, percentDone } from "../src/lib/course-rules";

const d = (s: string) => new Date(s);
test("when lessons open", () => {
  const joined = d("2026-12-22T00:00:00Z");
  assert.equal(opensAt({ mode: "self_paced", dripDays: 7, cohortStart: null }, 5, joined).getTime(), joined.getTime());
  assert.equal(opensAt({ mode: "drip", dripDays: 7, cohortStart: null }, 2, joined).toISOString(), "2027-01-05T00:00:00.000Z");
  assert.equal(opensAt({ mode: "cohort", dripDays: 3, cohortStart: d("2027-01-10T06:00:00Z") }, 1, joined).toISOString(), "2027-01-13T06:00:00.000Z");
});

test("course settings", () => {
  const now = d("2026-12-22T00:00:00Z");
  assert.equal(courseRefusal({ price: 0, mode: "self_paced", dripDays: 7, cohortStart: null, now }), null);
  assert.match(courseRefusal({ price: 200, mode: "self_paced", dripDays: 7, cohortStart: null, now })!, /at least/);
  assert.match(courseRefusal({ price: 1000, mode: "drip", dripDays: 0, cohortStart: null, now })!, /1 to 30/);
  assert.match(courseRefusal({ price: 1000, mode: "cohort", dripDays: 7, cohortStart: null, now })!, /start date/);
  assert.match(courseRefusal({ price: 1000, mode: "cohort", dripDays: 7, cohortStart: d("2026-12-01T00:00:00Z"), now })!, /future/);
  assert.match(courseRefusal({ price: 1000, mode: "weekly", dripDays: 7, cohortStart: null, now })!, /Choose/);
});

test("joining", () => {
  const live = { status: "live", mode: "cohort", cohortStart: d("2027-01-10T00:00:00Z"), lessons: 3 };
  assert.equal(joinRefusal(live, false, d("2027-01-01T00:00:00Z")), null);
  assert.match(joinRefusal(live, false, d("2027-01-11T00:00:00Z"))!, /started/);
  assert.match(joinRefusal(live, true)!, /Already/);
  assert.match(joinRefusal({ ...live, status: "draft" }, false)!, /isn't open/);
  assert.match(joinRefusal({ ...live, lessons: 0 }, false, d("2027-01-01T00:00:00Z"))!, /no lessons/);
});

test("progress and certificate numbers (C-EDU-114)", () => {
  assert.deepEqual([[0, 0], [0, 3], [1, 3], [2, 3], [3, 3], [299, 300], [4, 3]].map(([a, b]) => percentDone(a, b)), [0, 0, 33, 66, 100, 99, 100]);
  assert.match(certificateNo(new Uint8Array([0, 1, 2, 30, 31, 32, 255, 100, 200, 7])), /^EC-[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/);
});
