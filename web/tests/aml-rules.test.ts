import { test } from "node:test";
import assert from "node:assert/strict";
import { allAlerts, amlSettings, largeCash, manyLearners, overpayRefund, samePhone, structuring, type MoneyIn } from "../src/lib/aml-rules";

const st = amlSettings({ cashThreshold: 1_000_000, windowDays: 7, manyLearners: 3 });
const now = new Date("2026-12-22T09:00:00Z");
const day = (d: number) => new Date(now.getTime() - d * 86_400_000);
const pay = (id: string, amount: number, over: Partial<MoneyIn> = {}): MoneyIn => ({ id, kind: "fee", schoolId: "s1", studentId: "a", amount, method: "mtn_momo", phone: "0772123456", at: now, ...over });

test("AML settings are cleaned", () => {
  assert.deepEqual(amlSettings(null), { cashThreshold: 20_000_000, windowDays: 7, manyLearners: 5 });
  assert.equal(amlSettings({ windowDays: 0 }).windowDays, 1);
  assert.equal(samePhone("+256 772 123456"), "256772123456");
  assert.equal(samePhone("0772123456"), "256772123456");
  assert.equal(samePhone("772123456"), "256772123456");
});

test("large cash payments", () => {
  assert.equal(largeCash([pay("p1", 1_000_000, { method: "cash" }), pay("p2", 999_999, { method: "cash" }), pay("p3", 5_000_000)], st).length, 1);
});

test("structuring: 3 smaller payments from one phone in the window", () => {
  const rows = [pay("a", 400_000, { at: day(6) }), pay("b", 400_000, { at: day(3), phone: "+256772123456" }), pay("c", 300_000, { at: day(0) })];
  const a = structuring(rows, st);
  assert.equal(a.length, 1);
  assert.equal(a[0].amount, 1_100_000);
  assert.deepEqual(a[0].subjects, ["a", "b", "c"]);
  assert.equal(structuring([pay("a", 400_000, { at: day(9) }), pay("b", 400_000, { at: day(3) }), pay("c", 300_000)], st).length, 0, "outside the window");
  assert.equal(structuring(rows.slice(0, 2), st).length, 0, "only two");
  assert.equal(structuring(rows.map((r) => ({ ...r, amount: 100_000 })), st).length, 0, "under the limit together");
});

test("one phone paying for many learners in several schools", () => {
  const rows = [pay("1", 10, { studentId: "a" }), pay("2", 10, { studentId: "b" }), pay("3", 10, { studentId: "c", schoolId: "s2" })];
  assert.equal(manyLearners(rows, st, now).length, 1);
  assert.equal(manyLearners(rows.map((r) => ({ ...r, schoolId: "s1" })), st, now).length, 0, "one school");
  assert.equal(manyLearners(rows.slice(0, 2), st, now).length, 0, "two learners");
});

test("overpaid then refunded", () => {
  assert.equal(overpayRefund([{ refundId: "r", schoolId: "s1", paymentId: "p", invoiceDue: 900_000, paidTotal: 1_500_000, refundAmount: 600_000 }]).length, 1);
  assert.equal(overpayRefund([{ refundId: "r", schoolId: "s1", paymentId: "p", invoiceDue: 900_000, paidTotal: 900_000, refundAmount: 100_000 }]).length, 0);
  assert.equal(allAlerts([], [], st, now).length, 0);
});
