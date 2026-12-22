import { test } from "node:test";
import assert from "node:assert/strict";
import { collectionRate, groupTotals, lastMonths, monthKey } from "../src/lib/finance-rules";

test("months are counted in Kampala time", () => {
  assert.equal(monthKey(new Date("2026-11-30T22:30:00Z")), "2026-12");
  assert.equal(monthKey("2026-07-04"), "2026-07");
});

test("the last 12 months run oldest first across the year end", () => {
  const m = lastMonths("2027-02-10");
  assert.equal(m.length, 12);
  assert.equal(m[0], "2026-03");
  assert.equal(m[10], "2027-01");
  assert.equal(m[11], "2027-02");
});

test("collection rate is capped at 100 and empty when nothing was due", () => {
  assert.equal(collectionRate(750_000, 1_000_000), 75);
  assert.equal(collectionRate(1_200_000, 1_000_000), 100);
  assert.equal(collectionRate(0, 0), null);
});

test("totals are grouped and sorted largest first", () => {
  assert.deepEqual(groupTotals([{ c: "Food", a: 5 }, { c: "Fuel", a: 9 }, { c: "Food", a: 6 }], (r) => r.c, (r) => r.a), [{ name: "Food", total: 11 }, { name: "Fuel", total: 9 }]);
});
