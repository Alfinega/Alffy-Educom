import { test } from "node:test";
import assert from "node:assert/strict";
import { covers, nextPeriod, planRefusal, priceFor, scopeRefusal } from "../src/lib/library-rules";

test("plan prices", () => {
  assert.equal(planRefusal(5000, null), null);
  assert.equal(planRefusal(5000, 500), null);
  assert.match(planRefusal(100, null)!, /monthly/);
  assert.match(planRefusal(5000, 6000)!, /per person/);
  assert.match(planRefusal(5000, 50)!, /per person/);
});

test("what a subscription costs", () => {
  const plan = { monthlyPrice: 5000, seatPrice: 400 };
  assert.equal(priceFor("person", plan, 1), 5000);
  assert.equal(priceFor("department", plan, 6), 2400);
  assert.equal(priceFor("school", { ...plan, seatPrice: null }, 100), null);
});

test("who may pay for which group", () => {
  const base = { scope: "person" as const, age: null, isHod: false, department: null, isAdmin: false, seatPrice: 400, self: false };
  assert.equal(scopeRefusal(base), null);
  assert.match(scopeRefusal({ ...base, age: 16 })!, /under 18/);
  assert.match(scopeRefusal({ ...base, self: true })!, /own/);
  assert.match(scopeRefusal({ ...base, scope: "department" })!, /head of department/);
  assert.equal(scopeRefusal({ ...base, scope: "department", isHod: true, department: "Sciences" }), null);
  assert.match(scopeRefusal({ ...base, scope: "school" })!, /administrator/);
  assert.match(scopeRefusal({ ...base, scope: "school", isAdmin: true, seatPrice: null })!, /one person/);
});

test("months follow on, and coverage", () => {
  const now = new Date("2026-12-22T00:00:00Z"), later = new Date("2026-12-30T00:00:00Z");
  assert.equal(nextPeriod(null, now).startsAt.getTime(), now.getTime());
  assert.equal(nextPeriod(later, now).startsAt.getTime(), later.getTime());
  assert.equal(nextPeriod(new Date("2026-12-01T00:00:00Z"), now).startsAt.getTime(), now.getTime());
  const sub = { scope: "department", payerId: "h", department: "Sciences", startsAt: now, endsAt: later };
  assert.equal(covers(sub, { id: "t", departments: ["Sciences"], inSchool: true }, new Date("2026-12-25T00:00:00Z")), true);
  assert.equal(covers(sub, { id: "t", departments: ["Arts"], inSchool: true }, new Date("2026-12-25T00:00:00Z")), false);
  assert.equal(covers(sub, { id: "t", departments: ["Sciences"], inSchool: true }, later), false);
  assert.equal(covers({ ...sub, scope: "school" }, { id: "s", departments: [], inSchool: true }, new Date("2026-12-25T00:00:00Z")), true);
  assert.equal(covers({ ...sub, scope: "person" }, { id: "x", departments: [], inSchool: true }, new Date("2026-12-25T00:00:00Z")), false);
});
