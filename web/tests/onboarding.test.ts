import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultFirstYear, isOffered, levelPlan, schoolCode, STAGES, subjectOffered, subjectPlan, termPlan } from "../src/lib/onboarding-plan";

test("levels follow the Ugandan stages offered, and the last one graduates", () => {
  const o = levelPlan(["lower_secondary"]);
  assert.deepEqual(o.map((l) => l.name), ["S1", "S2", "S3", "S4"]);
  assert.deepEqual(o.map((l) => l.isFinal), [false, false, false, true]);
  const all = levelPlan(["upper_secondary", "nursery", "primary", "lower_secondary"]);
  assert.deepEqual(all.map((l) => l.name), ["S1", "S2", "S3", "S4", "S5", "S6"], "secondary only for now: nursery and primary are skipped");
  assert.equal(all.filter((l) => l.isFinal).length, 1);
  assert.deepEqual(all.map((l) => l.sortOrder), all.map((_, i) => i + 1));
  assert.deepEqual(levelPlan(["primary"]), []);
});

test("EDUCOM serves secondary schools only for now", () => {
  assert.deepEqual(STAGES.map((x) => x.value), ["lower_secondary", "upper_secondary"]);
  assert.ok(isOffered("upper_secondary") && !isOffered("primary") && !isOffered("nursery") && !isOffered("tertiary"));
  assert.ok(subjectOffered([]), "a subject with no stages is taught everywhere");
  assert.ok(subjectOffered(["primary", "lower_secondary"]));
  assert.ok(!subjectOffered(["nursery", "primary"]));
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
  assert.deepEqual(subjectPlan(["primary"]), [], "no primary subjects while EDUCOM is secondary only");
  const o = subjectPlan(["lower_secondary"]).find((x) => x.code === "MTC")!;
  assert.deepEqual(o.stages, ["lower_secondary"]);
  const both = subjectPlan(["primary", "lower_secondary"]);
  assert.ok(!both.some((x) => x.code === "SST" || x.code === "LIT"));
  assert.deepEqual(both.find((x) => x.code === "ENG")!.stages, ["lower_secondary"]);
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
