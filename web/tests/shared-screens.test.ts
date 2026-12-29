import assert from "node:assert/strict";
import { test } from "node:test";
import { CODE_ALPHABET, CODE_LENGTH, forScreen, pollOnScreen, readCode, screenProblem, screenState, showCode, tallyView } from "../src/lib/screen-rules";

const now = new Date("2027-02-01T09:00:00Z"), h = (n: number) => new Date(now.getTime() + n * 3_600_000);
const poll = (o = {}) => ({ id: "p", audience: "everyone", anonymous: true, showResults: "live", opensAt: h(-1), closesAt: h(5), cancelledAt: null, ...o });

test("a code is long enough and read however it is typed", () => {
  assert.ok(Math.log2(CODE_ALPHABET.length) * CODE_LENGTH > 55);
  assert.equal(new Set(CODE_ALPHABET).size, CODE_ALPHABET.length);
  assert.equal(showCode("ABCD2345WXYZ"), "ABCD-2345-WXYZ");
  assert.equal(readCode(" abcd 2345-wxyz "), "ABCD2345WXYZ");
  for (const x of ["", "ABCD", "ABCD-2345-WXY0", "ABCD2345WXYZA", "' or 1=1 --"]) assert.equal(readCode(x), null);
});
test("a screen needs a name, something to show and a last day within a year", () => {
  const v = { name: "Hall", streamId: null, boards: ["voting"], pollIds: [], until: "2027-02-05", maxDevices: 2 };
  assert.equal(screenProblem(v, "2027-02-01"), null);
  assert.equal(screenProblem({ ...v, until: "2027-02-01" }, "2027-02-01"), null);
  for (const bad of [{ name: "" }, { boards: [] }, { boards: ["fees"] }, { boards: ["timetable"] }, { until: "" }, { until: "2027-01-31" }, { until: "2028-02-05" }, { until: "soon" }, { maxDevices: 0 }, { maxDevices: 51 }, { maxDevices: 1.5 }]) assert.ok(screenProblem({ ...v, ...bad }, "2027-02-01"), JSON.stringify(bad));
});
test("it stops at its end and when it is turned off", () => {
  assert.equal(screenState({ expiresAt: h(1), revokedAt: null }, now), "on");
  assert.equal(screenState({ expiresAt: now, revokedAt: null }, now), "ended");
  assert.equal(screenState({ expiresAt: h(1), revokedAt: h(-1) }, now), "revoked");
});
test("staff and parents' votes show only when picked, cancelled ones never", () => {
  assert.equal(pollOnScreen(poll(), [], now), true);
  assert.equal(pollOnScreen(poll({ audience: "students" }), [], now), true);
  for (const audience of ["staff", "parents"]) { assert.equal(pollOnScreen(poll({ audience }), [], now), false); assert.equal(pollOnScreen(poll({ audience }), ["p"], now), true); }
  assert.equal(pollOnScreen(poll(), ["other"], now), false);
  assert.equal(pollOnScreen(poll({ cancelledAt: h(-1) }), ["p"], now), false);
  assert.equal(pollOnScreen(poll({ closesAt: h(-49) }), [], now), false);
});
test("totals follow the poll's own rule, and a secret ballot is held back", () => {
  assert.equal(tallyView(poll({ showResults: "after_close" }), 90, now), "hidden");
  assert.equal(tallyView(poll({ opensAt: h(1) }), 0, now), "hidden");
  assert.equal(tallyView(poll(), 4, now), "few");
  assert.equal(tallyView(poll(), 5, now), "held");
  assert.equal(tallyView(poll({ anonymous: false }), 1, now), "exact");
  assert.equal(tallyView(poll({ closesAt: h(-1) }), 4, now), "few");
  assert.equal(tallyView(poll({ closesAt: h(-1), showResults: "after_close" }), 12, now), "exact");
});
test("only notices for everyone, students or its own class", () => {
  for (const audience of ["staff", "parents"]) assert.equal(forScreen({ audience, streamId: null }, "c"), false);
  assert.equal(forScreen({ audience: "all", streamId: null }, null), true);
  assert.equal(forScreen({ audience: "stream", streamId: "c" }, "c"), true);
  assert.equal(forScreen({ audience: "stream", streamId: "d" }, "c"), false);
  assert.equal(forScreen({ audience: "stream", streamId: null }, null), false);
});
