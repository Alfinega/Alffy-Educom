import { test } from "node:test";
import assert from "node:assert/strict";
import { LSC_CATALOGUE, catalogueMatch, cataloguePlan, cleanIdentifier, curriculumChoices, defaultCurriculum, indexMatchesCentre, usesMarks } from "../src/lib/curriculum";

test("only O-Level can follow the Lower Secondary Curriculum; it is the default there", () => {
  assert.deepEqual(curriculumChoices("lower_secondary"), ["lsc", "marks"]);
  assert.deepEqual(curriculumChoices("upper_secondary"), ["marks"]);
  assert.deepEqual(curriculumChoices("primary"), ["marks"]);
  assert.equal(defaultCurriculum("lower_secondary"), "lsc");
  assert.equal(defaultCurriculum("nursery"), "marks");
  assert.equal(usesMarks("lsc"), false);
  assert.equal(usesMarks("marks"), true);
  assert.equal(usesMarks(undefined), true, "unknown means the old model");
});

test("the NCDC list: 7 compulsory in S3 and S4, 10 named compulsory in S1 and S2 plus one RE subject", () => {
  assert.equal(LSC_CATALOGUE.filter((c) => c.upper).length, 7);
  assert.equal(LSC_CATALOGUE.filter((c) => c.lower).length, 10);
  assert.ok(LSC_CATALOGUE.filter((c) => c.upper).every((c) => c.lower), "everything compulsory in S3 and S4 is compulsory in S1 and S2");
  assert.ok(LSC_CATALOGUE.every((c) => c.upper ? c.group === null : true), "compulsory subjects have no elective group");
  assert.deepEqual(LSC_CATALOGUE.filter((c) => c.group === "religious").map((c) => c.code), ["CRE", "IRE"]);
  assert.equal(new Set(LSC_CATALOGUE.map((c) => c.code)).size, LSC_CATALOGUE.length, "codes are unique");
});

test("matching existing subjects by name and alias", () => {
  assert.equal(catalogueMatch("English")?.code, "ENG");
  assert.equal(catalogueMatch("  history & political education ")?.code, "HPE");
  assert.equal(catalogueMatch("Luganda")?.code, "LOC");
  assert.equal(catalogueMatch("General Paper"), null);
});

test("catalogue plan marks what exists, adds the rest, never reuses a code", () => {
  const plan = cataloguePlan([
    { id: "1", name: "English Language", code: "ENG", stages: ["primary", "lower_secondary"] },
    { id: "2", name: "Mathematics", code: "MTC", stages: ["primary"] },
    { id: "3", name: "Literacy", code: "LIT", stages: ["nursery", "primary"] },
    { id: "4", name: "Physics", code: "PE", stages: [] },
    { id: "5", name: "Kiswahili", code: "KIS", stages: ["lower_secondary"] },
  ]);
  assert.deepEqual(plan.update.map((u) => u.id).sort(), ["1", "2", "4", "5"], "Literacy is not on the list and is left alone");
  const maths = plan.update.find((u) => u.id === "2")!;
  assert.deepEqual(maths.stages, ["primary", "lower_secondary"], "an existing subject is offered at O-Level too");
  assert.equal(maths.lscCompulsoryUpper, true);
  assert.deepEqual(plan.update.find((u) => u.id === "4")!.stages, [], "every-stage subjects stay every-stage");
  const kis = plan.update.find((u) => u.id === "5")!;
  assert.deepEqual([kis.lscCompulsoryLower, kis.lscCompulsoryUpper, kis.lscElectiveGroup], [true, false, "language"]);
  assert.equal(plan.insert.length, LSC_CATALOGUE.length - 4);
  const pe = plan.insert.find((x) => x.name === "Physical Education")!;
  assert.equal(pe.code, "PE2", "PE is taken by the school's Physics, so the new subject gets PE2");
  assert.equal(pe.category, "core");
  assert.equal(plan.insert.find((x) => x.name === "Agriculture")!.category, "elective");
  assert.ok(plan.insert.every((x) => x.stages.length === 1 && x.stages[0] === "lower_secondary"));
  assert.equal(cataloguePlan([...plan.insert.map((x, i) => ({ id: `n${i}`, ...x })), { id: "1", name: "English", code: "ENG", stages: [] }, { id: "2", name: "Maths", code: "MTC", stages: [] }, { id: "4", name: "Physics", code: "PE", stages: [] }, { id: "5", name: "Kiswahili", code: "KIS", stages: [] }]).insert.length, 0, "running it again adds nothing");
});

test("identifiers are trimmed, upper-cased and checked", () => {
  assert.equal(cleanIdentifier("  u0001/023 ", "Index"), "U0001/023");
  assert.equal(cleanIdentifier("", "LIN"), null);
  assert.equal(cleanIdentifier(null, "LIN"), null);
  assert.throws(() => cleanIdentifier("ab", "LIN"), /LIN/);
  assert.throws(() => cleanIdentifier("A1;drop", "LIN"));
  assert.ok(indexMatchesCentre("U0001/023", "U0001"));
  assert.ok(!indexMatchesCentre("U0002/023", "U0001"));
  assert.ok(indexMatchesCentre(null, "U0001"));
});
