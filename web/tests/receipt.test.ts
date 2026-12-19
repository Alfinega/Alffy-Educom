import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPrefix, receiptSettings, receiptTotals } from "../src/lib/receipt-rules";

test("receipt totals are fixed at the time of each receipt", () => {
  const inv = { amount: 500_000, discount: 50_000 };
  const pays = [
    { id: "b", amount: 200_000, status: "cleared", clearedAt: new Date("2026-02-10"), receiptNo: "RCP-000002" },
    { id: "a", amount: 100_000, status: "cleared", clearedAt: new Date("2026-02-01"), receiptNo: "RCP-000001" },
    { id: "p", amount: 300_000, status: "pending", clearedAt: null, receiptNo: null },
    { id: "c", amount: 200_000, status: "cleared", clearedAt: new Date("2026-03-01"), receiptNo: "RCP-000003" },
  ];
  assert.deepEqual(receiptTotals(inv, pays, "a"), { due: 450_000, paidToDate: 100_000, balance: 350_000, overpaid: 0 });
  assert.deepEqual(receiptTotals(inv, pays, "b"), { due: 450_000, paidToDate: 300_000, balance: 150_000, overpaid: 0 });
  assert.deepEqual(receiptTotals(inv, pays, "c"), { due: 450_000, paidToDate: 500_000, balance: 0, overpaid: 50_000 });
  assert.equal(receiptTotals(inv, pays, "p"), null);
});

test("receipt prefix and defaults", () => {
  assert.equal(cleanPrefix(" rcp "), "RCP");
  assert.equal(cleanPrefix("MHS-26"), "MHS-26");
  assert.equal(cleanPrefix("1AB"), null);
  assert.equal(cleanPrefix("A"), null);
  assert.equal(cleanPrefix("TOO-LONG-X"), null);
  assert.equal(receiptSettings(undefined).showBalance, true);
  assert.equal(receiptSettings({ showBalance: false }).showLines, true);
});
