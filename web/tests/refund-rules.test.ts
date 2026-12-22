import { test } from "node:test";
import assert from "node:assert/strict";
import { netOfRefunds, refundable, refundDecisionProblem, statusAfterRefund } from "../src/lib/refund-rules";

test("only what wasn't already asked for or paid back can be refunded", () => {
  assert.equal(refundable(500_000, []), 500_000);
  assert.equal(refundable(500_000, [{ amount: 100_000, status: "paid" }, { amount: 50_000, status: "requested" }, { amount: 400_000, status: "rejected" }]), 350_000);
  assert.equal(refundable(100, [{ amount: 100, status: "approved" }]), 0);
});

test("the person who asked can't approve", () => {
  assert.match(refundDecisionProblem({ requestedBy: "u1", status: "requested" }, "u1") ?? "", /Someone other than/);
  assert.equal(refundDecisionProblem({ requestedBy: "u1", status: "requested" }, "u2"), null);
  assert.match(refundDecisionProblem({ requestedBy: "u1", status: "paid" }, "u2") ?? "", /already answered/);
});

test("a payment is refunded once all of it is paid back", () => {
  assert.equal(statusAfterRefund(500, 500), "refunded");
  assert.equal(statusAfterRefund(500, 100), "cleared");
  assert.equal(netOfRefunds({ amount: 500, refunded: 120 }), 380);
});
