import { test } from "node:test";
import assert from "node:assert/strict";
import { breakGlassOpen, penaltyEffect, recoveryProblem } from "../src/lib/safety-net-rules";

const now = new Date("2026-12-22T10:00:00Z");
const later = new Date("2026-12-23T10:00:00Z"), earlier = new Date("2026-12-21T10:00:00Z");

test("school penalty ladder: the highest standing level decides; restricted features add up; expired or lifted ones don't count", () => {
  assert.deepEqual(penaltyEffect([], now), { level: 0, featuresOff: [], readOnly: null, adminsOnly: false, warning: null });
  const w = penaltyEffect([{ level: 1, features: [], reason: "late DPPA forms" }], now);
  assert.equal(w.level, 1); assert.equal(w.warning, "late DPPA forms"); assert.equal(w.readOnly, null);
  const r = penaltyEffect([{ level: 2, features: ["chat"], reason: "a" }, { level: 2, features: ["market", "chat"], reason: "b" }], now);
  assert.deepEqual(r.featuresOff.sort(), ["chat", "market"]); assert.equal(r.readOnly, null);
  const ro = penaltyEffect([{ level: 3, features: [], reason: "unpaid fines" }], now);
  assert.match(ro.readOnly!, /read-only/); assert.ok(!ro.adminsOnly);
  assert.ok(penaltyEffect([{ level: 4, features: [], reason: "x" }], now).adminsOnly);
  assert.ok(penaltyEffect([{ level: 5, features: [], reason: "x" }], now).adminsOnly);
  assert.equal(penaltyEffect([{ level: 4, features: [], reason: "x", expiresAt: earlier }], now).level, 0);
  assert.equal(penaltyEffect([{ level: 4, features: [], reason: "x", liftedAt: earlier }], now).level, 0);
  assert.equal(penaltyEffect([{ level: 4, features: [], reason: "x", expiresAt: later }], now).level, 4);
});

test("recovering an erased record takes two people and must be within 30 days", () => {
  const e = { status: "recovery_requested", recoveryRequestedBy: "a", eraseAfter: later };
  assert.equal(recoveryProblem(e, "b", now), null);
  assert.match(recoveryProblem(e, "a", now)!, /Someone else/);
  assert.match(recoveryProblem({ ...e, eraseAfter: earlier }, "b", now)!, /30 days/);
  assert.match(recoveryProblem({ ...e, status: "scheduled" }, "b", now)!, /Nobody has asked/);
});

test("break-glass opens only while BREAK_GLASS_UNTIL is in the next 24 hours", () => {
  assert.ok(!breakGlassOpen(undefined, now));
  assert.ok(!breakGlassOpen("not a date", now));
  assert.ok(!breakGlassOpen(earlier.toISOString(), now));
  assert.ok(breakGlassOpen("2026-12-22T12:00:00Z", now));
  assert.ok(!breakGlassOpen("2026-12-30T12:00:00Z", now)); // more than a day ahead is refused, so it can't be left open
});
