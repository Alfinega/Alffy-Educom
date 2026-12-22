import { test } from "node:test";
import assert from "node:assert/strict";
import { checkProblem, maskAccount, paymentsClearedIn, payoutBlocker, usableFromFor } from "../src/lib/payout-rules";

const now = new Date("2026-12-22T10:00:00Z");

test("payouts need a checked account, and a changed one waits", () => {
  assert.match(payoutBlocker(null, now)!, /no payout account/);
  assert.match(payoutBlocker({ status: "pending", usableFrom: null }, now)!, /identity check/);
  assert.equal(payoutBlocker({ status: "verified", usableFrom: now }, now), null);
  assert.match(payoutBlocker({ status: "verified", usableFrom: new Date("2026-12-24T10:00:00Z") }, now)!, /can be used from 24 Dec 2026, 13:00/);
});

test("the first account can be used at once, a change after 48 hours", () => {
  assert.equal(usableFromFor(now, false).getTime(), now.getTime());
  assert.equal(usableFromFor(now, true).toISOString(), "2026-12-24T10:00:00.000Z");
});

test("checks", () => {
  const ok = { requestedBy: "a", checkerId: "b", nameMatches: true, howConfirmed: "Called the head teacher on the registered number", registrationNo: "ME/S/1234" };
  assert.equal(checkProblem(ok), null);
  assert.match(checkProblem({ ...ok, checkerId: "a" })!, /Someone else/);
  assert.match(checkProblem({ ...ok, registrationNo: " " })!, /registration/);
  assert.match(checkProblem({ ...ok, nameMatches: false })!, /name on the account/);
  assert.match(checkProblem({ ...ok, howConfirmed: "ok" })!, /how you confirmed/);
});

test("masking and clearance", () => {
  assert.equal(maskAccount("0123 4567 8901"), "•••• 8901");
  assert.equal(maskAccount("12"), "••••");
  assert.equal(paymentsClearedIn("ug", new Set(["UG"])), true);
  assert.equal(paymentsClearedIn("KE", new Set(["UG"])), false);
});
