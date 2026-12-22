import { test } from "node:test";
import assert from "node:assert/strict";
import { extractTags, normaliseTag, shareTarget, stricterRating, trending } from "../src/lib/social-rules";

test("extractTags finds hashtags once, lower case, in order", () => {
  assert.deepEqual(extractTags("Good luck #Exams and #S4 #exams! See #sports_day."), ["exams", "s4", "sports_day"]);
  assert.deepEqual(extractTags("#start of line"), ["start"]);
});

test("extractTags skips things that aren't tags", () => {
  assert.deepEqual(extractTags("C#2 and a#b and #1 and # and &#39; and #x"), []);
  assert.deepEqual(extractTags("#" + "a".repeat(31)), []);
  assert.deepEqual(extractTags("#" + "a".repeat(30)), ["a".repeat(30)]);
});

test("extractTags keeps at most ten", () => {
  const body = Array.from({ length: 12 }, (_, i) => `#tag${String.fromCharCode(97 + i)}`).join(" ");
  assert.equal(extractTags(body).length, 10);
});

test("normaliseTag", () => {
  assert.equal(normaliseTag("#Exams"), "exams");
  assert.equal(normaliseTag(" sports_day "), "sports_day");
  assert.equal(normaliseTag("1abc"), null);
  assert.equal(normaliseTag("a b"), null);
  assert.equal(normaliseTag(undefined), null);
});

test("stricterRating takes the older age group", () => {
  assert.equal(stricterRating("all", "16"), "16");
  assert.equal(stricterRating("18", "13"), "18");
  assert.equal(stricterRating("all", "all"), "all");
  assert.equal(stricterRating("junk", "13"), "13");
});

test("trending ranks by people, then posts, and counts one person once", () => {
  const rows = [
    { tags: ["exams", "spam"], authorId: "a" }, { tags: ["spam"], authorId: "a" }, { tags: ["spam"], authorId: "a" },
    { tags: ["exams"], authorId: "b" }, { tags: ["sports"], authorId: "c" }, { tags: ["sports", "sports"], authorId: "d" },
  ];
  assert.deepEqual(trending(rows), [
    { tag: "exams", people: 2, posts: 2 }, { tag: "sports", people: 2, posts: 2 }, { tag: "spam", people: 1, posts: 3 },
  ]);
  assert.equal(trending(rows, 1).length, 1);
});

test("shareTarget points at the original", () => {
  assert.equal(shareTarget({ id: "s2", sharedPostId: "p1" }), "p1");
  assert.equal(shareTarget({ id: "p1", sharedPostId: null }), "p1");
});
