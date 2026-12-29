import { test } from "node:test";
import assert from "node:assert/strict";
import { categoryFor, competitionRefusal, KIND_LABEL, KIND_START, KINDS, MAX_CATEGORIES, MAX_STAGES, parseCategories, stageNow } from "../src/lib/competition-rules";

/* School competitions (C-EDU-113, C-EDU-119). */

const stages = [{ name: "School round", startsOn: "2027-02-01", endsOn: "2027-02-03" }, { name: "Finals", startsOn: "2027-03-10", endsOn: "2027-03-10" }];

test("where a competition is today", () => {
  assert.deepEqual(stageNow(stages, "2027-01-01"), { index: 0, when: "before" });
  assert.deepEqual(stageNow(stages, "2027-02-03"), { index: 0, when: "during" });
  assert.deepEqual(stageNow(stages, "2027-02-04"), { index: 1, when: "before" });
  assert.deepEqual(stageNow(stages, "2027-03-11"), { index: 1, when: "after" });
  // Two stages at once: the later one counts.
  assert.equal(stageNow([{ name: "a", startsOn: "2027-02-01", endsOn: "2027-02-28" }, { name: "b", startsOn: "2027-02-10", endsOn: "2027-02-20" }], "2027-02-15").index, 1);
});

test("what a competition form refuses", () => {
  const ok = { kind: "science", name: "Science fair", organiser: "", details: "", stages, categories: ["Biology"], fee: 20_000 };
  assert.equal(competitionRefusal(ok), null);
  assert.equal(competitionRefusal({ ...ok, categories: [], fee: 0 }), null);
  for (const bad of [{ kind: "chess" }, { name: " a " }, { stages: [] }, { stages: [...stages].reverse() }, { stages: [{ ...stages[0], endsOn: "2027-01-31" }] }, { stages: [{ ...stages[0], startsOn: "2027-02-30" }] },
    { stages: [{ ...stages[0], startsOn: "2027-13-01" }] }, { stages: [{ ...stages[0], name: " " }] }, { stages: Array(9).fill(stages[0]) }, { fee: -1 }, { fee: 1.5 }, { fee: NaN }, { categories: Array.from({ length: 11 }, (_, i) => `c${i}`) }])
    assert.ok(competitionRefusal({ ...ok, ...bad }), JSON.stringify(bad));
});

test("categories: no blanks or repeats, and a learner needs a real one", () => {
  assert.deepEqual(parseCategories("Football\n netball , Netball;\n\nFootball"), ["Football", "netball"]);
  assert.equal(categoryFor([], "anything"), "");
  assert.equal(categoryFor(["A"], ""), "A");
  assert.equal(categoryFor(["A", "B"], ""), null);
  assert.equal(categoryFor(["A", "B"], "B"), "B");
  assert.equal(categoryFor(["A", "B"], "C"), null);
});

test("every ready-made kind has a name and gives the form a start it accepts", () => {
  for (const k of KINDS) {
    const { stages: names, categories } = KIND_START[k];
    assert.ok(KIND_LABEL[k] && names.length >= 1 && names.length <= MAX_STAGES && categories.length <= MAX_CATEGORIES, k);
    assert.equal(competitionRefusal({ kind: k, name: "Term one contest", organiser: "", details: "", stages: names.map((n) => ({ name: n || "Contest day", startsOn: "2027-03-01", endsOn: "2027-03-02" })), categories, fee: 0 }), null, k);
  }
});
