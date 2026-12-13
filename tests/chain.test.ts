import { test } from "node:test";
import assert from "node:assert/strict";
import { payoutApprovalProblem, switchApplies, wideLiftStep, wideSwitchApprovalProblem, wideSwitchRequestProblem } from "../src/lib/chain-rules";

const master = { id: "m1", systemRole: "system_master" as const }, master2 = { id: "m2", systemRole: "system_master" as const };
const admin = { id: "a1", systemRole: "system_admin" as const }, operator = { id: "o1", systemRole: "system_operator" as const }, school = { id: "x", systemRole: null };

test("level 0: only a System Master asks, and a second System Master approves", () => {
  assert.equal(wideSwitchRequestProblem(0, master), null);
  assert.ok(wideSwitchRequestProblem(0, admin));
  assert.match(wideSwitchApprovalProblem(0, master, master.id)!, /second System Master/);
  assert.equal(wideSwitchApprovalProblem(0, master2, master.id), null);
  assert.ok(wideSwitchApprovalProblem(0, admin, master.id));
});

test("level 1: a System Admin asks, a System Master approves", () => {
  assert.equal(wideSwitchRequestProblem(1, admin), null);
  assert.ok(wideSwitchRequestProblem(1, operator));
  assert.ok(wideSwitchRequestProblem(1, school));
  assert.equal(wideSwitchApprovalProblem(1, master, admin.id), null);
  assert.ok(wideSwitchApprovalProblem(1, admin, master.id), "a System Admin can't approve");
  assert.ok(wideSwitchApprovalProblem(1, master, master.id), "nobody approves their own request");
});

test("lifting: level 1 by any Master, level 0 by two Masters", () => {
  assert.equal(wideLiftStep(1, master, null), "lift");
  assert.match(wideLiftStep(1, admin, null), /System Master/);
  assert.equal(wideLiftStep(0, master, null), "ask");
  assert.match(wideLiftStep(0, master, master.id), /second/);
  assert.equal(wideLiftStep(0, master2, master.id), "lift");
});

test("payouts from escrow are released by EDUCOM only", () => {
  assert.equal(payoutApprovalProblem(admin), null);
  assert.equal(payoutApprovalProblem(master), null);
  assert.ok(payoutApprovalProblem(operator));
  assert.ok(payoutApprovalProblem(school));
});

test("a switch reaches its school, its region, or everyone", () => {
  const ug = { id: "s1", country: "UG" }, ke = { id: "s2", country: "KE" };
  const base = { status: "active", liftedAt: null };
  assert.ok(switchApplies({ ...base, schoolId: null, region: null }, ke));
  assert.ok(switchApplies({ ...base, schoolId: null, region: "UG" }, ug));
  assert.ok(!switchApplies({ ...base, schoolId: null, region: "UG" }, ke));
  assert.ok(!switchApplies({ ...base, schoolId: "s1", region: null }, ke));
  assert.ok(!switchApplies({ status: "pending", liftedAt: null, schoolId: null, region: null }, ug), "pending until approved");
});
