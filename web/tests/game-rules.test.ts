import { test } from "node:test";
import assert from "node:assert/strict";
import { afterStep, answerRefusal, createRefusal, gameCode, joinRefusal, leaderboard, pickQuestions, playable, points, stepRefusal } from "../src/lib/game-rules";

const q = (id: string, over: Partial<{ kind: string; options: string[]; answer: string | null }> = {}) => ({ id, kind: "mcq", prompt: `Q${id}`, options: ["a", "b", "c"], answer: "1", ...over });

test("only multiple-choice questions with a valid answer are played", () => {
  const items = [q("1"), q("2", { kind: "short" }), q("3", { options: ["only"] }), q("4", { answer: null }), q("5", { answer: "7" }), q("6", { answer: "x" })];
  assert.deepEqual(playable(items).map((x) => x.id), ["1"]);
  const picked = pickQuestions([q("1"), q("2"), q("3")], 2, () => 0);
  assert.equal(picked.length, 2);
  assert.equal(typeof picked[0].answer, "number");
  assert.ok(picked.every((p) => p.bankItemId && p.options.length === 3));
});

test("creating a game checks counts, timer and the bank", () => {
  assert.equal(createRefusal({ count: 10, seconds: 20, available: 12 }), null);
  assert.match(createRefusal({ count: 2, seconds: 20, available: 12 })!, /3 to 20/);
  assert.match(createRefusal({ count: 10, seconds: 5, available: 12 })!, /10 to 60 seconds/);
  assert.match(createRefusal({ count: 10, seconds: 20, available: 0 })!, /no multiple-choice/);
  assert.match(createRefusal({ count: 10, seconds: 20, available: 4 })!, /only 4/);
});

test("faster right answers score more; wrong answers score nothing", () => {
  assert.equal(points(true, 0, 20), 1000);
  assert.equal(points(true, 10_000, 20), 750);
  assert.equal(points(true, 20_000, 20), 500);
  assert.equal(points(true, 25_000, 20), 500);
  assert.equal(points(false, 0, 20), 0);
});

test("the host's steps go lobby, question, reveal, next, finished", () => {
  assert.match(stepRefusal("lobby", "start", 0)!, /at least one player/);
  assert.equal(stepRefusal("lobby", "start", 3), null);
  assert.match(stepRefusal("lobby", "reveal", 3)!, /no open question/);
  assert.match(stepRefusal("question", "next", 3)!, /Reveal the answer/);
  assert.match(stepRefusal("finished", "end", 3)!, /ended/);
  assert.deepEqual(afterStep("lobby", "start", 0, 5), { status: "question", current: 0 });
  assert.deepEqual(afterStep("question", "reveal", 2, 5), { status: "reveal", current: 2 });
  assert.deepEqual(afterStep("reveal", "next", 2, 5), { status: "question", current: 3 });
  assert.deepEqual(afterStep("reveal", "next", 4, 5), { status: "finished", current: 4 });
  assert.deepEqual(afterStep("question", "end", 1, 5), { status: "finished", current: 1 });
});

test("joining and answering", () => {
  assert.equal(joinRefusal({ status: "lobby", isStudent: true, inClass: true, hostIsMe: false }), null);
  assert.match(joinRefusal({ status: "lobby", isStudent: false, inClass: true, hostIsMe: false })!, /Only students/);
  assert.match(joinRefusal({ status: "lobby", isStudent: true, inClass: false, hostIsMe: false })!, /another class/);
  assert.match(joinRefusal({ status: "finished", isStudent: true, inClass: true, hostIsMe: false })!, /ended/);
  const base = { mode: "live" as const, status: "question" as const, index: 1, current: 1, total: 5, choice: 0, options: 3, already: false, ms: 5000, seconds: 20 };
  assert.equal(answerRefusal(base), null);
  assert.match(answerRefusal({ ...base, index: 0 })!, /closed/);
  assert.match(answerRefusal({ ...base, already: true })!, /already answered/);
  assert.match(answerRefusal({ ...base, choice: 3 })!, /Pick one/);
  assert.match(answerRefusal({ ...base, ms: 22_000 })!, /Time is up/);
  assert.equal(answerRefusal({ ...base, ms: 21_000 }), null);
  assert.equal(answerRefusal({ ...base, mode: "practice", ms: 600_000 }), null);
  assert.match(answerRefusal({ ...base, status: "reveal" })!, /closed/);
});

test("leaderboard ranks with ties; codes are six digits", () => {
  const b = leaderboard([{ name: "B", score: 900 }, { name: "A", score: 900 }, { name: "C", score: 1500 }, { name: "D", score: 0 }]);
  assert.deepEqual(b.map((x) => [x.name, x.rank]), [["C", 1], ["A", 2], ["B", 2], ["D", 4]]);
  assert.match(gameCode(() => 0), /^100000$/);
  assert.match(gameCode(() => 0.999999), /^\d{6}$/);
});
