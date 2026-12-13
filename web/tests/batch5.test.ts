import { test } from "node:test";
import assert from "node:assert/strict";
import { canMove, feeOf, ageOn, sellerRule, spendCheck, canStartChat, directKey, TRANSITIONS, type PurchaseState } from "../src/lib/community-rules";
import { sealFor, unsealFor } from "../src/lib/totp";

test("Purchase states can't be skipped or reversed", () => {
  assert.ok(canMove("PENDING", "AUTHORISED"));
  assert.ok(canMove("AUTHORISED", "CAPTURED"));
  assert.ok(!canMove("PENDING", "CAPTURED"));
  assert.ok(!canMove("CAPTURED", "SETTLED"));
  assert.ok(canMove("CAPTURED", "DELIVERY_CONFIRMED") && canMove("DELIVERY_CONFIRMED", "SETTLED"));
  assert.ok(!canMove("SETTLED", "REFUNDED"));
  assert.ok(canMove("DISPUTED", "DISPUTE_RESOLVED_BUYER") && canMove("DISPUTE_RESOLVED_BUYER", "REFUND_INITIATED") && canMove("REFUND_INITIATED", "REFUNDED"));
  // Every state is reachable from PENDING.
  const seen = new Set<PurchaseState>(["PENDING"]), q: PurchaseState[] = ["PENDING"];
  while (q.length) for (const n of TRANSITIONS[q.shift()!]) if (!seen.has(n)) { seen.add(n); q.push(n); }
  assert.equal(seen.size, Object.keys(TRANSITIONS).length);
});

test("Fees are whole shillings and never exceed the price", () => {
  assert.equal(feeOf(10_000), 500);
  assert.equal(feeOf(1_010), 51);
  assert.equal(feeOf(500), 25);
  for (const a of [500, 777, 12_345, 5_000_000]) { const f = feeOf(a); assert.ok(Number.isInteger(f) && f >= 0 && f < a); }
});

test("Age and selling rules (decision 12)", () => {
  assert.equal(ageOn("2010-12-13", new Date("2026-12-12T00:00:00Z")), 15);
  assert.equal(ageOn("2010-12-12", new Date("2026-12-12T00:00:00Z")), 16);
  assert.equal(sellerRule(12, true).ok, false);
  assert.equal(sellerRule(15, false).ok, false);
  assert.deepEqual(sellerRule(15, true), { ok: true, review: true });
  assert.deepEqual(sellerRule(19, false), { ok: true, review: false });
  assert.deepEqual(sellerRule(null, false), { ok: true, review: false });
});

test("Spending checks: frozen, balance, daily limit, parent approval", () => {
  const w = { balance: 20_000, frozen: false, dailyLimit: 15_000 as number | null, approveAbove: 10_000 as number | null, spentToday: 0 };
  assert.equal(spendCheck(w, 5_000), "ok");
  assert.equal(spendCheck(w, 12_000), "approval");
  assert.match(spendCheck({ ...w, spentToday: 10_000 }, 6_000), /spending limit/);
  assert.match(spendCheck(w, 25_000), /Not enough/);
  assert.match(spendCheck({ ...w, frozen: true }, 1), /frozen/);
  assert.equal(spendCheck({ ...w, dailyLimit: null, approveAbove: null }, 20_000), "ok");
});

test("Chat is scoped by role", () => {
  const none = { teaches: false, teachesChildOf: false, sameClass: false };
  const admin = { userId: "a", role: "institution_admin" as const }, t = { userId: "t", role: "staff" as const }, h = { userId: "h", role: "hod" as const };
  const st = { userId: "s", role: "student" as const }, st2 = { userId: "s2", role: "student" as const }, par = { userId: "p", role: "parent" as const }, par2 = { userId: "p2", role: "parent" as const };
  assert.ok(canStartChat(admin, st, none) && canStartChat(par, admin, none));
  assert.ok(canStartChat(t, h, none));
  assert.ok(!canStartChat(t, st, none) && canStartChat(st, t, { ...none, teaches: true }));
  assert.ok(!canStartChat(t, par, none) && canStartChat(t, par, { ...none, teachesChildOf: true }));
  assert.ok(!canStartChat(st, st2, none) && canStartChat(st, st2, { ...none, sameClass: true }));
  assert.ok(!canStartChat(par, par2, { teaches: true, teachesChildOf: true, sameClass: true }));
  assert.ok(!canStartChat(par, st, { teaches: true, teachesChildOf: true, sameClass: true }));
  assert.ok(!canStartChat(t, t, none));
  assert.equal(directKey("x", "b", "a"), directKey("x", "a", "b"));
});

test("Chat encryption uses its own key and detects tampering", () => {
  const sealed = sealFor("chat", "Habari");
  assert.notEqual(sealed, "Habari");
  assert.equal(unsealFor("chat", sealed), "Habari");
  assert.throws(() => unsealFor("other", sealed));
  const parts = sealed.split("."); parts[3] = Buffer.from("tampered").toString("base64");
  assert.throws(() => unsealFor("chat", parts.join(".")));
});
