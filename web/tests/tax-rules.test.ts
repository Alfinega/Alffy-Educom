import { test } from "node:test";
import assert from "node:assert/strict";
import { byMonth, isMonth, longMonth, monthOf, monthRange, whtSettings, withholding } from "../src/lib/tax-rules";

const on = whtSettings({ rate: 6, threshold: 1_000_000, tin: " 1000123456 " });

test("withholding tax: cleans the settings and starts switched off", () => {
  assert.deepEqual(on, { rate: 6, threshold: 1_000_000, tin: "1000123456" });
  assert.deepEqual(whtSettings(null), { rate: 0, threshold: 0, tin: null });
  assert.deepEqual(whtSettings({ rate: 99, threshold: -5 }), { rate: 30, threshold: 0, tin: null });
  assert.equal(whtSettings({ rate: "abc" }).rate, 0);
});

test("withholding tax: withholds only when on, not exempt and at or over the threshold", () => {
  assert.deepEqual(withholding(1_500_000, on, false), { rate: 6, withheld: 90_000, net: 1_410_000 });
  assert.equal(withholding(1_000_000, on, false).withheld, 60_000);
  assert.deepEqual(withholding(999_999, on, false), { rate: 0, withheld: 0, net: 999_999 });
  assert.deepEqual(withholding(1_500_000, on, true), { rate: 0, withheld: 0, net: 1_500_000 });
  assert.equal(withholding(1_500_000, whtSettings(null), false).withheld, 0);
});

test("withholding tax: rounds to whole shillings", () => {
  assert.deepEqual(withholding(1_234_567, on, false), { rate: 6, withheld: 74_074, net: 1_160_493 });
});

test("withholding tax: handles months", () => {
  assert.equal(monthOf("2026-12-05"), "2026-12");
  assert.equal(longMonth("2026-12"), "December 2026");
  assert.deepEqual(monthRange("2027-02"), { from: "2027-02-01", to: "2027-02-28" });
  assert.equal(monthRange("2028-02").to, "2028-02-29");
  assert.equal(isMonth("2026-13"), false);
  assert.equal(isMonth("2026-01"), true);
});

test("withholding tax: totals by month, newest first", () => {
  const rows = [{ month: "2026-11", g: 100, t: 6 }, { month: "2026-12", g: 200, t: 12 }, { month: "2026-11", g: 50, t: 3 }];
  assert.deepEqual(byMonth(rows, (r) => ({ gross: r.g, tax: r.t })), [
    { month: "2026-12", count: 1, gross: 200, tax: 12 },
    { month: "2026-11", count: 2, gross: 150, tax: 9 },
  ]);
});
