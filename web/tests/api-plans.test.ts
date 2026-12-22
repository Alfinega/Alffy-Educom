import { test } from "node:test";
import assert from "node:assert/strict";
import { apiOrderProblem, apiPlanPeriod, apiPlans, currentApiPlan, kampalaDay, payReference } from "../src/lib/platform-pay-rules";

test("API plans are cleaned and paid plans stay off sale until priced", () => {
  const p = apiPlans({ developer: { daily: 20, price: 30000 }, free: { daily: 1000, price: 999 } });
  assert.equal(p.developer.daily, 100);
  assert.equal(p.developer.price, 30000);
  assert.equal(p.free.price, 0);
  assert.equal(p.business.daily, 500000);
  assert.match(apiOrderProblem("business", p)!, /hasn't set a price/);
  assert.match(apiOrderProblem("free", p)!, /Choose/);
  assert.equal(apiOrderProblem("developer", p), null);
});

test("which plan a school is on, and how a month runs on", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  assert.equal(currentApiPlan(undefined, now).code, "free");
  assert.equal(currentApiPlan({ plan: "developer", until: "2026-12-01T00:00:00Z" }, now).code, "free");
  const cur = currentApiPlan({ plan: "developer", until: "2027-01-01T00:00:00Z" }, now);
  assert.equal(cur.code, "developer");
  assert.equal(apiPlanPeriod(cur, "developer", now).toISOString(), "2027-01-31T00:00:00.000Z");
  assert.equal(apiPlanPeriod(cur, "business", now).toISOString(), "2027-01-21T12:00:00.000Z");
});

test("Kampala day and references", () => {
  assert.equal(kampalaDay(new Date("2026-12-22T21:30:00Z")), "2026-12-23");
  assert.match(payReference("api_plan"), /^API-[0-9A-Z]{8}$/);
});
