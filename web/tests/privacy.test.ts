import { test } from "node:test";
import assert from "node:assert/strict";
import { dueOn, hoursSince, isOverdue } from "../src/lib/privacy-rules";

test("request deadlines and overdue", () => {
  assert.equal(dueOn("2027-01-10"), "2027-02-09");
  assert.equal(dueOn("2027-01-10", 14), "2027-01-24");
  assert.ok(isOverdue({ status: "open", dueOn: "2027-02-09" }, "2027-02-10"));
  assert.ok(!isOverdue({ status: "open", dueOn: "2027-02-09" }, "2027-02-09"));
  assert.ok(!isOverdue({ status: "completed", dueOn: "2027-02-09" }, "2027-03-01"));
});

test("hours since a breach was found", () => {
  assert.equal(hoursSince(new Date("2027-01-01T00:00:00Z"), new Date("2027-01-02T01:30:00Z")), 25);
});
