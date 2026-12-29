import { test } from "node:test";
import assert from "node:assert/strict";
import { isDay, lessonRefusal, summarise, topicState } from "../src/lib/topic-progress-rules";

/* Topic progress (C-EDU-117). */

test("a topic is covered once any lesson finished it", () => {
  assert.equal(topicState([]), "not_started");
  assert.equal(topicState([{ finished: false }, { finished: false }]), "started");
  // Recorded out of order, the finishing lesson still counts.
  assert.equal(topicState([{ finished: true }, { finished: false }]), "covered");
});

test("per cent is 100 only when everything is covered", () => {
  assert.deepEqual(summarise([]), { topics: 0, covered: 0, started: 0, percent: 0 });
  assert.deepEqual(summarise(["covered", "started", "not_started"]), { topics: 3, covered: 1, started: 1, percent: 33 });
  assert.equal(summarise([...Array(299).fill("covered"), "started"]).percent, 99);
  assert.equal(summarise(["covered", "covered"]).percent, 100);
});

test("which days and notes are refused", () => {
  const year = { startsOn: "2027-02-01", endsOn: "2027-12-03" }, ok = { taughtOn: "2027-03-10", note: "Adding fractions" };
  assert.equal(lessonRefusal(ok, year, "2027-03-10"), null);
  for (const [v, today] of [[{ ...ok, taughtOn: "2027-03-11" }, "2027-03-10"], [{ ...ok, taughtOn: "2027-01-31" }, "2027-03-10"], [{ ...ok, taughtOn: "2027-12-04" }, "2027-12-20"], [{ ...ok, taughtOn: "10/03/2027" }, "2027-03-10"], [{ ...ok, note: "x".repeat(501) }, "2027-03-10"]] as const) assert.ok(lessonRefusal(v, year, today), JSON.stringify(v).slice(0, 60));
  assert.ok(!isDay("2027-02-30") && isDay("2028-02-29"));
});
