import { test } from "node:test";
import assert from "node:assert/strict";
import { identifier, studentIdentifiersSchema, subjectFormSchema } from "../../brain/src/schemas";
import { LSC_CATALOGUE, catalogueMatch, cataloguePlan, curriculumChoices, defaultCurriculum, indexMatchesCentre, usesMarks } from "../src/lib/curriculum";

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

test("identifiers (Zod) are trimmed, upper-cased and checked", () => {
  assert.equal(identifier("Index").parse("  u0001/023 "), "U0001/023");
  assert.equal(identifier("LIN").parse(""), null);
  assert.equal(identifier("LIN").parse(undefined), null);
  assert.throws(() => identifier("LIN").parse("ab"), /LIN/);
  assert.throws(() => identifier("LIN").parse("A1;drop"));
  assert.throws(() => studentIdentifiersSchema.parse({ id: "not-a-uuid", lin: "CM123" }));
  assert.deepEqual(studentIdentifiersSchema.parse({ id: "6f1c2a3e-1b2c-4d5e-8f90-1a2b3c4d5e6f", lin: " cm 123 " }), { id: "6f1c2a3e-1b2c-4d5e-8f90-1a2b3c4d5e6f", lin: "CM123", unebIndexNo: null });
  assert.ok(indexMatchesCentre("U0001/023", "U0001"));
  assert.ok(!indexMatchesCentre("U0002/023", "U0001"));
  assert.ok(indexMatchesCentre(null, "U0001"));
});

test("subject form (Zod): checkboxes, codes and elective group", () => {
  const v = subjectFormSchema.parse({ name: "Agriculture", code: "agr", department: "Practical subjects", category: "elective", lscElectiveGroup: "practical", stage_lower_secondary: "on", unebCode: "" });
  assert.equal(v.id, null);
  assert.equal(v.code, "AGR");
  assert.equal(v.unebCode, null);
  assert.equal(v.lscCompulsoryLower, false);
  assert.equal(v.stage_lower_secondary, true);
  assert.equal(v.stage_primary, false);
  assert.throws(() => subjectFormSchema.parse({ name: "X", code: "X", department: "Sciences", category: "core" }), /name/);
  assert.throws(() => subjectFormSchema.parse({ name: "Art", code: "ART", department: "Arts", category: "core", lscElectiveGroup: "sports" }));
});
