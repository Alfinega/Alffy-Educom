import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRubric, rubricMax, rubricScore, rubricText, type Rubric } from "../src/lib/rubric";

const text = "Spelling | Poor 0 | Fair 2 | Good 4\nArgument | Weak 1 | Clear 3 | Strong 6";

test("a typed rubric reads into criteria and levels, and back", () => {
  const r = parseRubric(text);
  assert.ok("rubric" in r && r.rubric);
  assert.equal(r.rubric.criteria.length, 2);
  assert.deepEqual(r.rubric.criteria[1].levels[2], { label: "Strong", points: 6 });
  assert.equal(rubricMax(r.rubric), 10);
  assert.equal(rubricText(r.rubric), text);
});

test("blank means no rubric; bad lines give a plain reason", () => {
  assert.deepEqual(parseRubric("  \n "), { rubric: null });
  assert.match((parseRubric("Spelling | Good") as { error: string }).error, /2 to 6 levels/);
  assert.match((parseRubric("Spelling | Poor 0 | Good four") as { error: string }).error, /whole number/);
  assert.match((parseRubric("| Poor 0 | Good 4") as { error: string }).error, /criterion's name/);
  assert.match((parseRubric("A | x 0 | y 60\nB | x 0 | y 60") as { error: string }).error, /more than 100/);
  assert.match((parseRubric("A | x 0 | y 0") as { error: string }).error, /at least 1/);
});

test("a level label can hold spaces and numbers", () => {
  const r = parseRubric("Diagram | Not drawn 0 | Drawn, 2 parts labelled 3");
  assert.ok("rubric" in r && r.rubric);
  assert.deepEqual(r.rubric.criteria[0].levels[1], { label: "Drawn, 2 parts labelled", points: 3 });
});

test("the score adds the chosen levels and needs every criterion", () => {
  const r = (parseRubric(text) as { rubric: Rubric }).rubric;
  assert.deepEqual(rubricScore(r, [2, 1]), { score: 7 });
  assert.deepEqual(rubricScore(r, [0, 0]), { score: 1 });
  assert.ok("error" in rubricScore(r, [2]));
  assert.ok("error" in rubricScore(r, [2, 5]));
});
