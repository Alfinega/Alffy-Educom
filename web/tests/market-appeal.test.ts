import { test } from "node:test";
import assert from "node:assert/strict";
import { APPEAL_HOURS, appealDecisionRefusal, appealRefusal, loserOf, sweepStep } from "../src/lib/market-appeal";

const t0 = new Date("2026-12-22T10:00:00Z");
const base = { state: "DISPUTE_RESOLVED_BUYER", buyerId: "b", sellerId: "s", decidedAt: t0, decidedBy: "m1", appealedAt: null as Date | null, appealOutcome: null as string | null };
const h = (n: number) => new Date(t0.getTime() + n * 3600_000);

test("the side that lost may appeal once, within the window", () => {
  assert.equal(loserOf("DISPUTE_RESOLVED_BUYER"), "seller");
  assert.equal(appealRefusal(base, "s", h(1)), null);
  assert.match(appealRefusal(base, "b", h(1))!, /went against/);
  assert.match(appealRefusal(base, "s", h(APPEAL_HOURS + 1))!, /close/);
  assert.match(appealRefusal({ ...base, appealedAt: h(2) }, "s", h(3))!, /already/);
  assert.match(appealRefusal({ ...base, state: "DISPUTED" }, "s", h(1))!, /no decision/);
  assert.equal(appealRefusal({ ...base, state: "DISPUTE_RESOLVED_SELLER" }, "b", h(1)), null);
});

test("a different manager decides the appeal", () => {
  const appealed = { ...base, appealedAt: h(2) };
  assert.equal(appealDecisionRefusal(appealed, "m2"), null);
  assert.match(appealDecisionRefusal(appealed, "m1")!, /other than/);
  assert.match(appealDecisionRefusal(appealed, "s")!, /own order/);
  assert.match(appealDecisionRefusal(base, "m2")!, /no open appeal/);
  assert.match(appealDecisionRefusal({ ...appealed, appealOutcome: "upheld" }, "m2")!, /no open appeal/);
});

test("the sweep finishes decisions nobody can change any more", () => {
  assert.equal(sweepStep(base, h(1)), null);
  assert.equal(sweepStep(base, h(APPEAL_HOURS + 1)), "finish");
  assert.equal(sweepStep({ ...base, appealedAt: h(2) }, h(APPEAL_HOURS + 1)), null);
  assert.equal(sweepStep({ ...base, appealedAt: h(2) }, h(2 + 7 * 24 + 1)), "finish_lapsed");
  assert.equal(sweepStep({ ...base, state: "REFUNDED" }, h(500)), null);
});
