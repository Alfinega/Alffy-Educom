import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesSearch, mayRemove, normaliseQuestion, promptKey } from "../src/lib/question-bank-rules";

test("multiple choice keeps options and stores the answer as an index", () => {
  const r = normaliseQuestion({ kind: "mcq", prompt: "  Capital of Uganda? ", options: ["Entebbe", " Kampala ", "", "Gulu"], answer: "b", marks: 2 });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.q, { kind: "mcq", prompt: "Capital of Uganda?", options: ["Entebbe", "Kampala", "Gulu"], answer: "1", marks: 2 });
});

test("multiple choice refuses bad options and answers", () => {
  assert.equal(normaliseQuestion({ kind: "mcq", prompt: "Pick", options: ["One"], answer: "A", marks: 1 }).ok, false);
  assert.equal(normaliseQuestion({ kind: "mcq", prompt: "Pick one", options: ["A", "B"], answer: "C", marks: 1 }).ok, false);
  assert.equal(normaliseQuestion({ kind: "mcq", prompt: "Pick one", options: ["Yes", "yes"], answer: "A", marks: 1 }).ok, false);
  assert.equal(normaliseQuestion({ kind: "mcq", prompt: "Pick one", options: ["A", "B", "C", "D", "E", "F", "G"], answer: "A", marks: 1 }).ok, false);
});

test("short answers keep a marking guide, and marks and length are checked", () => {
  const r = normaliseQuestion({ kind: "short", prompt: "Name a lake.", options: ["x"], answer: " Victoria ", marks: 3 });
  assert.ok(r.ok && r.q.answer === "Victoria" && r.q.options.length === 0);
  assert.equal(normaliseQuestion({ kind: "short", prompt: "Hi", options: [], answer: null, marks: 1 }).ok, false);
  assert.equal(normaliseQuestion({ kind: "short", prompt: "Name a lake.", options: [], answer: null, marks: 0 }).ok, false);
  assert.equal(normaliseQuestion({ kind: "essay", prompt: "Name a lake.", options: [], answer: null, marks: 1 }).ok, false);
});

test("the same question matches however it is spaced or cased", () => {
  assert.equal(promptKey("  Name a  LAKE in Uganda? "), promptKey("name a lake in uganda"));
  assert.notEqual(promptKey("Name a lake"), promptKey("Name a river"));
});

test("search needs every word in the question or topic", () => {
  assert.ok(matchesSearch({ prompt: "Name a lake in Uganda", topic: "Geography" }, "lake geog"));
  assert.ok(!matchesSearch({ prompt: "Name a lake in Uganda", topic: null }, "lake river"));
});

test("only the author or an approver removes a question", () => {
  assert.ok(mayRemove({ isAuthor: true, isApprover: false }));
  assert.ok(mayRemove({ isAuthor: false, isApprover: true }));
  assert.ok(!mayRemove({ isAuthor: false, isApprover: false }));
});
