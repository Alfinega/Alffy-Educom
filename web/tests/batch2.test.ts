import { test } from "node:test";
import assert from "node:assert/strict";
import { paye, payslip, workingDays, libraryFine } from "../src/lib/payroll";

test("PAYE follows the July 2026 bands", () => {
  assert.equal(paye(300_000), 0);
  assert.equal(paye(335_000), 0);
  assert.equal(paye(410_000), 15_000);
  assert.equal(paye(485_000), 33_750);
  assert.equal(paye(1_000_000), 188_250); // 33,750 + 30% of 515,000
  assert.equal(paye(12_000_000), 33_750 + 0.3 * (12_000_000 - 485_000) + 200_000);
});

test("payslip: NSSF 5%/10%, other deductions, unpaid leave", () => {
  const p = payslip({ basic: 1_200_000, allowances: [{ name: "Housing", amount: 300_000 }], deductions: [{ name: "SACCO", amount: 50_000 }] });
  assert.equal(p.gross, 1_500_000);
  assert.equal(p.nssfEmployee, 75_000);
  assert.equal(p.nssfEmployer, 150_000);
  assert.equal(p.paye, 33_750 + 0.3 * (1_500_000 - 485_000));
  assert.equal(p.net, 1_500_000 - p.paye - 75_000 - 50_000);
  const u = payslip({ basic: 1_100_000, allowances: [], deductions: [], unpaidLeaveDays: 2, workingDays: 22 });
  assert.equal(u.gross, 1_000_000);
});

test("working days and library fines", () => {
  assert.equal(workingDays("2026-12-07", "2026-12-13"), 5);
  assert.equal(workingDays("2026-12-12", "2026-12-13"), 0);
  assert.equal(libraryFine("2026-12-01", "2026-12-04"), 1500);
  assert.equal(libraryFine("2026-12-01", "2026-11-30"), 0);
  assert.equal(libraryFine("2026-01-01", "2026-12-01"), 20_000);
});
