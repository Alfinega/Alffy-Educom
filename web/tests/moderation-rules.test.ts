import { test } from "node:test";
import assert from "node:assert/strict";
import { appealProblem, matches, overlap, ratingAllows, ratingsFor } from "../src/lib/moderation-rules";

test("ratings: a 15-year-old sees Everyone and 13+, adults see all", () => {
  assert.ok(ratingAllows("13", 15) && !ratingAllows("16", 15) && ratingAllows("all", 9) && ratingAllows(null, 9));
  assert.ok(ratingAllows("18", null));
  assert.deepEqual(ratingsFor(15), ["all", "13"]);
  assert.deepEqual(ratingsFor(null), ["all", "13", "16", "18"]);
});

const essay = "Photosynthesis is the process by which green plants use sunlight water and carbon dioxide to make glucose and oxygen. It takes place in the chloroplasts of the leaf cells where chlorophyll absorbs light energy. The light dependent reactions split water and release oxygen while the Calvin cycle fixes carbon dioxide into sugars that the plant uses for growth and energy storage.";
test("plagiarism: copied answers score high, own words score low, short answers aren't judged", () => {
  const copy = essay.replace("Photosynthesis is", "Photosynthesis is basically").toUpperCase();
  const own = "Plants feed themselves by catching light in their leaves. Inside each leaf cell are tiny green parts that trap the energy of the sun, and with it the plant joins water from the soil with a gas from the air. The result is sugar for food and oxygen that leaves through small holes under the leaf, which is why forests matter for the air we breathe every day of our lives.";
  assert.ok(overlap(essay, copy)! > 0.9);
  assert.ok(overlap(essay, own)! < 0.1);
  assert.equal(overlap("too short to judge", essay), null);
  const m = matches({ id: "a", body: essay }, [{ id: "a", body: essay }, { id: "b", body: copy }, { id: "c", body: own }]);
  assert.deepEqual(m.map((x) => x.other.id), ["b"]);
});

test("appeals: only the author, only while hidden, only once", () => {
  assert.equal(appealProblem({ authorId: "u", hidden: true }, "u", false), null);
  assert.match(appealProblem({ authorId: "u", hidden: true }, "v", false)!, /wrote it/);
  assert.match(appealProblem({ authorId: "u", hidden: false }, "u", false)!, /isn't hidden/);
  assert.match(appealProblem({ authorId: "u", hidden: true }, "u", true)!, /already/);
});
