import { test } from "node:test";
import assert from "node:assert/strict";
import { askRefusal, bodyRefusal, seatOf, sessionRefusal, statusAfter } from "../src/lib/question-rules";

/* Questions and feedback (C-EDU-115). */

const q = { kind: "question", userId: "student", toUserId: "teacher" }, f = { kind: "feedback", userId: "parent", toUserId: null };
const p = (id: string, admin = false, safeguarding = false) => ({ id, admin, safeguarding });

test("who may read and write", () => {
  assert.equal(seatOf(q, p("student")), "asker");
  assert.equal(seatOf(q, p("teacher")), "answerer");
  assert.equal(seatOf(q, p("other")), null);
  assert.equal(seatOf(q, p("head", true)), "overseer");
  assert.equal(seatOf(q, p("lead", false, true)), "overseer");
  assert.equal(seatOf(f, p("head", true)), "answerer");
  assert.equal(seatOf(f, p("lead", false, true)), null);
  assert.equal(seatOf(f, p("teacher")), null);
  // An admin who asked is the asker, not an overseer.
  assert.equal(seatOf({ ...f, userId: "head" }, p("head", true)), "asker");
});

test("what is refused", () => {
  const ok = { kind: "question", title: "Fractions", body: "How do I add them?" };
  assert.equal(askRefusal(ok), null);
  for (const bad of [{ kind: "chat" }, { title: "a" }, { title: "x".repeat(121) }, { body: " " }, { body: "x".repeat(4001) }]) assert.ok(askRefusal({ ...ok, ...bad }));
  assert.ok(bodyRefusal(""));
  const now = new Date("2027-01-04T09:00:00Z");
  assert.equal(sessionRefusal(new Date("2027-01-05T09:00:00Z"), now), null);
  for (const d of ["2027-01-04T09:00:00Z", "2027-06-01T09:00:00Z", "nonsense"]) assert.ok(sessionRefusal(new Date(d), now), d);
  assert.deepEqual([statusAfter("asker"), statusAfter("answerer")], ["open", "answered"]);
});
