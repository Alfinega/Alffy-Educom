import { test } from "node:test";
import assert from "node:assert/strict";
import { checkinStatus, codeFor, codeValid, distanceM, locationVerdict, parseCode, sessionProblem, todoProblem, WINDOW_S } from "../src/lib/qr-attendance-rules";

const id = "3f2b6c1e-8a7d-4e3f-9b1a-2c4d5e6f7a8b";
const secret = "s3cret-for-tests";

test("codes change each window and the last one is still accepted", () => {
  const t = 1_800_000_000_000;
  const c = codeFor(id, secret, t);
  const p = parseCode(c)!;
  assert.ok(p);
  assert.equal(codeValid(secret, p, t), true);
  assert.equal(codeValid(secret, p, t + WINDOW_S * 1000), true);
  assert.equal(codeValid(secret, p, t + 2 * WINDOW_S * 1000), false);
  assert.notEqual(codeFor(id, secret, t + WINDOW_S * 1000), c);
});

test("a code signed with another secret, or edited, is refused", () => {
  const t = 1_800_000_000_000;
  const p = parseCode(codeFor(id, "other", t))!;
  assert.equal(codeValid(secret, p, t), false);
  const q = parseCode(codeFor(id, secret, t))!;
  assert.equal(codeValid(secret, { ...q, w: q.w + 1 }, t + WINDOW_S * 1000), false);
  assert.equal(parseCode("nonsense"), null);
  assert.equal(parseCode(`${id}.1.short`), null);
});

test("distance is about right", () => {
  // 0.001 degrees of latitude is about 111 metres.
  const d = distanceM({ lat: 0.3136, lng: 32.5811 }, { lat: 0.3146, lng: 32.5811 });
  assert.ok(d > 105 && d < 117, String(d));
});

test("location verdicts", () => {
  const c = { lat: 0.3136, lng: 32.5811, radiusM: 150 };
  assert.deepEqual(locationVerdict(null, null), { ok: true, distance: null });
  assert.equal(locationVerdict(c, null).ok, false);
  assert.deepEqual(locationVerdict(c, { lat: 0.3137, lng: 32.5811, accuracy: 20 }).ok, true);
  const far = locationVerdict(c, { lat: 0.3236, lng: 32.5811, accuracy: 20 });
  assert.equal(far.ok, false);
  assert.equal(!far.ok && far.reason, "outside");
  const vague = locationVerdict(c, { lat: 0.3137, lng: 32.5811, accuracy: 900 });
  assert.equal(!vague.ok && vague.reason, "imprecise");
  // 200 m away with 60 m accuracy: 200 - 60 = 140, inside 150.
  assert.equal(locationVerdict(c, { lat: 0.3136 + 0.0018, lng: 32.5811, accuracy: 60 }).ok, true);
  assert.equal(locationVerdict(c, { lat: Number.NaN, lng: 1, accuracy: 5 }).ok, false);
});

test("late after the cut-off", () => {
  assert.equal(checkinStatus(1000, 2000), "present");
  assert.equal(checkinStatus(2001, 2000), "late");
});

test("register settings", () => {
  assert.equal(sessionProblem({ minutes: 15, lateAfter: 10, radiusM: null, lat: null, lng: null }), null);
  assert.match(sessionProblem({ minutes: 2, lateAfter: 0, radiusM: null, lat: null, lng: null })!, /5 to 120/);
  assert.match(sessionProblem({ minutes: 15, lateAfter: 20, radiusM: null, lat: null, lng: null })!, /Late after/);
  assert.match(sessionProblem({ minutes: 15, lateAfter: 5, radiusM: 150, lat: null, lng: null })!, /location/);
  assert.match(sessionProblem({ minutes: 15, lateAfter: 5, radiusM: 10, lat: 0.3, lng: 32 })!, /30 to 2000/);
  assert.equal(sessionProblem({ minutes: 15, lateAfter: 5, radiusM: 150, lat: 0.3, lng: 32 }), null);
});

test("to-do checks", () => {
  assert.equal(todoProblem({ title: "Mark S2 books", notes: "", dueOn: "2027-01-12" }), null);
  assert.match(todoProblem({ title: "  ", notes: "", dueOn: null })!, /title/);
  assert.match(todoProblem({ title: "x".repeat(201), notes: "", dueOn: null })!, /200/);
  assert.match(todoProblem({ title: "ok", notes: "", dueOn: "2027-13-40" })!, /real date/);
});
