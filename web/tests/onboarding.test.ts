import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultFirstYear, levelPlan, schoolCode, subjectPlan, termPlan } from "../src/lib/onboarding-plan";

test("levels follow the Ugandan stages offered, and the last one graduates", () => {
  const o = levelPlan(["lower_secondary"]);
  assert.deepEqual(o.map((l) => l.name), ["S1", "S2", "S3", "S4"]);
  assert.deepEqual(o.map((l) => l.isFinal), [false, false, false, true]);
  const all = levelPlan(["upper_secondary", "nursery", "primary", "lower_secondary"]);
  assert.equal(all.length, 16);
  assert.equal(all[0].name, "Baby Class");
  assert.equal(all.at(-1)!.name, "S6");
  assert.equal(all.filter((l) => l.isFinal).length, 1);
  assert.deepEqual(all.map((l) => l.sortOrder), all.map((_, i) => i + 1));
  assert.equal(levelPlan(["primary"]).at(-1)!.name, "P7");
});

test("three terms with three-week holidays, ending on the year's last day", () => {
  const t = termPlan("2027-02-01", "2027-12-03");
  assert.equal(t.length, 3);
  assert.equal(t[0].startsOn, "2027-02-01");
  assert.equal(t[2].endsOn, "2027-12-03");
  for (let i = 0; i < 2; i++) {
    const gap = (Date.parse(t[i + 1].startsOn) - Date.parse(t[i].endsOn)) / 86_400_000;
    assert.equal(gap, 22, "21 holiday days between terms");
    assert.ok(t[i].endsOn > t[i].startsOn);
  }
  assert.throws(() => termPlan("2027-03-01", "2027-02-01"));
});

test("starter subjects only for the stages offered", () => {
  const p = subjectPlan(["primary"]);
  assert.ok(p.some((x) => x.code === "SST"));
  assert.ok(!p.some((x) => x.code === "BIO"));
  const o = subjectPlan(["lower_secondary"]).find((x) => x.code === "MTC")!;
  assert.deepEqual(o.stages, ["lower_secondary"]);
});

test("school codes from initials, skipping taken ones", () => {
  assert.equal(schoolCode("Light High School Seguku", []), "LHSS-001");
  assert.equal(schoolCode("Light High School Seguku", ["LHSS-001", "LHSS-002"]), "LHSS-003");
  assert.equal(schoolCode("St. Mary's College Kisubi", []), "SMCK-001");
  assert.equal(schoolCode("123", []), "SCH-001");
});

test("first academic year: next year from October in Kampala", () => {
  assert.equal(defaultFirstYear(new Date("2026-09-30T20:00:00Z")), 2026);
  assert.equal(defaultFirstYear(new Date("2026-09-30T21:30:00Z")), 2027, "already 1 October in Kampala");
  assert.equal(defaultFirstYear(new Date("2027-03-01T00:00:00Z")), 2027);
});
