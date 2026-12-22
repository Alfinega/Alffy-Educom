import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LSC_RULE, lscPromotionDecision, lscRule } from "../src/lib/lsc-promotion";

const kid = { studentId: "s1", name: "Irene Achieng" };
const levels = { rule: "levels" as const, minLevel: 1.5, maxBasicSubjects: 2, requireProject: true };

test("default rule moves everyone with scores up, and no distinctions", () => {
  const d = lscPromotionDecision(kid, [{ name: "English", level: 0.9 }, { name: "Maths", level: 1.0 }], false, DEFAULT_LSC_RULE, false);
  assert.equal(d.decision, "promote");
  assert.equal(d.model, "lsc");
  assert.equal(d.distinction, false);
  assert.equal(d.average, 1);
  assert.deepEqual(d.basic, ["English", "Maths"]);
  assert.equal(d.noProject, true);
});

test("no scores means no results", () => {
  assert.equal(lscPromotionDecision(kid, [{ name: "English", level: null }], true, DEFAULT_LSC_RULE, false).decision, "no_results");
  assert.equal(lscPromotionDecision(kid, [], true, DEFAULT_LSC_RULE, false).decision, "no_results");
});

test("levels rule: average, Basic count and project", () => {
  const good = [{ name: "English", level: 2.4 }, { name: "Maths", level: 1.4 }, { name: "Physics", level: 2.0 }];
  assert.equal(lscPromotionDecision(kid, good, true, levels, false).decision, "promote");
  assert.equal(lscPromotionDecision(kid, good, false, levels, false).decision, "repeat", "project required");
  assert.equal(lscPromotionDecision(kid, good, false, { ...levels, requireProject: false }, false).decision, "promote");
  const manyBasic = [{ name: "A", level: 1.4 }, { name: "B", level: 1.2 }, { name: "C", level: 1.0 }, { name: "D", level: 3 }];
  assert.equal(lscPromotionDecision(kid, manyBasic, true, { ...levels, minLevel: 0 }, false).decision, "repeat", "three at Basic, limit two");
  assert.equal(lscPromotionDecision(kid, [{ name: "A", level: 1.4 }, { name: "B", level: 1.4 }], true, levels, false).decision, "repeat", "average 1.4 is below 1.5");
  assert.equal(lscPromotionDecision(kid, [{ name: "A", level: 1.5 }, { name: "B", level: 1.4 }], true, levels, false).decision, "promote", "average 1.45 rounds to 1.5");
});

test("final level graduates instead of promoting", () => {
  assert.equal(lscPromotionDecision(kid, [{ name: "English", level: 2 }], true, DEFAULT_LSC_RULE, true).decision, "graduate");
});

test("lscRule fills defaults and clamps", () => {
  assert.deepEqual(lscRule(undefined), DEFAULT_LSC_RULE);
  assert.deepEqual(lscRule({ rule: "levels", minLevel: 9, maxBasicSubjects: -2, requireProject: true }), { rule: "levels", minLevel: 3, maxBasicSubjects: 0, requireProject: true });
  assert.equal(lscRule({ rule: "bogus" as never }).rule, "all");
});
