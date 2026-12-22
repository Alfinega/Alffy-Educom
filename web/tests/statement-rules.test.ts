import { test } from "node:test";
import assert from "node:assert/strict";
import { ageBucket, reconcile, statementLines } from "../src/lib/statement-rules";

test("debts are aged from their due date", () => {
  assert.equal(ageBucket("2026-12-30", "2026-12-22"), "Not yet due");
  assert.equal(ageBucket("2026-12-01", "2026-12-22"), "1 to 30 days late");
  assert.equal(ageBucket("2026-10-01", "2026-12-22"), "61 to 90 days late");
  assert.equal(ageBucket("2026-05-01", "2026-12-22"), "Over 90 days late");
});

test("statement files are read by column name, day first, money out left out", () => {
  const r = statementLines([["Txn Date", "Details", "Amount"], ["05/12/2026", "MTN MOMO MTN-ABC12345", "500,000"], ["06/12/2026", "Bank charges", "-5000"], ["2026-12-07", "Deposit RCP-000002", "1115000"]]);
  assert.equal(r.problem, null);
  assert.deepEqual(r.lines.map((l) => [l.line, l.date, l.amount]), [[2, "2026-12-05", 500000], [4, "2026-12-07", 1115000]]);
  assert.match(statementLines([["When", "How much"]]).problem ?? "", /no rows/);
});

test("lines match by reference first, then by one same amount within 3 days", () => {
  const pays = [
    { id: "a", receiptNo: "RCP-000001", providerRef: "MTN-ABC12345", amount: 500000, day: "2026-12-04", method: "mtn_momo" },
    { id: "b", receiptNo: "RCP-000002", providerRef: null, amount: 1115000, day: "2026-12-07", method: "bank" },
    { id: "c", receiptNo: "RCP-000003", providerRef: null, amount: 50000, day: "2026-12-10", method: "cash" },
    { id: "d", receiptNo: "RCP-000004", providerRef: null, amount: 50000, day: "2026-12-11", method: "cash" },
  ];
  const r = reconcile([
    { line: 2, date: "2026-12-05", amount: 500000, text: "MTN MOMO MTN-ABC12345" },
    { line: 3, date: "2026-12-08", amount: 1115000, text: "Cash deposit" },
    { line: 4, date: "2026-12-10", amount: 50000, text: "Deposit" },
    { line: 5, date: "2026-12-20", amount: 70000, text: "Unknown" },
  ], pays);
  assert.deepEqual(r.matched.map((m) => [m.line.line, m.payment.id, m.how]), [[2, "a", "reference"], [3, "b", "amount and date"]]);
  assert.deepEqual(r.unmatched.map((l) => l.line), [4, 5]);
  assert.deepEqual(r.missing.map((p) => p.id), ["c", "d"]);
});
