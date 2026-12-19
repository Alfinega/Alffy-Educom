import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, firstPeriod, limitProblem, nextPeriod, periodPrice, platformInvoiceNo, statusOn } from "../src/lib/billing-rules";

test("billing periods: monthly and annual, clamped at month ends", () => {
  assert.deepEqual(firstPeriod("2027-01-15", "monthly"), { start: "2027-01-15", end: "2027-02-14" });
  assert.deepEqual(nextPeriod("2027-02-14", "monthly"), { start: "2027-02-15", end: "2027-03-14" });
  assert.deepEqual(firstPeriod("2027-01-31", "monthly"), { start: "2027-01-31", end: "2027-02-27" }, "31 Jan + 1 month clamps to 28 Feb");
  assert.deepEqual(firstPeriod("2026-12-19", "annual"), { start: "2026-12-19", end: "2027-12-18" });
  assert.deepEqual(nextPeriod("2027-11-30", "monthly"), { start: "2027-12-01", end: "2027-12-31" });
});

test("prices: annual is ten months; custom stays null", () => {
  assert.equal(periodPrice(92500, "monthly"), 92500);
  assert.equal(periodPrice(92500, "annual"), 925000);
  assert.equal(periodPrice(null, "annual"), null);
});

test("plan limits", () => {
  const basic = { maxStudents: 500, maxStaff: 50 };
  assert.equal(limitProblem("students", 499, 1, basic, "Basic"), null);
  assert.match(limitProblem("students", 500, 1, basic, "Basic")!, /allows 500 active students; this would make 501/);
  assert.match(limitProblem("staff", 50, 2, basic, "Basic")!, /50 staff/);
  assert.equal(limitProblem("staff", 9999, 5, { maxStudents: null, maxStaff: null }, "Premium"), null);
});

test("subscription status: trials, grace, suspension and recovery", () => {
  const trial = { status: "trialing" as const, trialEndsOn: "2027-01-31", onTrialPlan: true };
  assert.equal(statusOn("2027-01-31", trial, null), "trialing");
  assert.equal(statusOn("2027-02-01", trial, null), "past_due");
  assert.equal(statusOn("2027-02-02", { ...trial, status: "past_due" }, null), "past_due", "an expired trial stays past due until a plan is chosen");
  assert.equal(statusOn("2027-02-22", { ...trial, status: "past_due" }, null), "suspended");
  assert.equal(statusOn("2030-01-01", { status: "trialing", trialEndsOn: null, onTrialPlan: true }, null), "trialing", "open-ended pilot never ends by itself");
  const active = { status: "active" as const, trialEndsOn: null, onTrialPlan: false };
  assert.equal(statusOn("2027-03-08", active, "2027-03-01"), "active", "within 7 grace days");
  assert.equal(statusOn("2027-03-09", active, "2027-03-01"), "past_due");
  assert.equal(statusOn("2027-03-22", active, "2027-03-01"), "past_due");
  assert.equal(statusOn("2027-03-23", active, "2027-03-01"), "suspended");
  assert.equal(statusOn("2027-04-01", { ...active, status: "suspended" }, null), "active", "paid up again");
  assert.equal(statusOn("2027-04-01", { ...active, status: "cancelled" }, "2027-01-01"), "cancelled");
});

test("helpers", () => {
  assert.equal(addDays("2027-02-27", 2), "2027-03-01");
  assert.equal(platformInvoiceNo(2027, 12), "EDU-2027-000012");
});
