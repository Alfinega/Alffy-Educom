import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyRefusal, planRecipients, quoted, replySubject, snippet, subjectRefusal } from "../src/lib/mail-rules";

test("subjects and bodies", () => {
  assert.ok(subjectRefusal(" "));
  assert.ok(subjectRefusal("x".repeat(201)));
  assert.equal(subjectRefusal("Fees for term 1"), null);
  assert.ok(bodyRefusal(""));
  assert.ok(bodyRefusal("x".repeat(20_001)));
  assert.equal(replySubject("Fees", "re"), "Re: Fees");
  assert.equal(replySubject("Re: RE: Fees", "re"), "Re: Fees");
  assert.equal(replySubject("Re: Fees", "fwd"), "Fwd: Fees");
  assert.match(quoted("Sarah", "1 Jan", "a\nb"), /Sarah wrote:\n> a\n> b$/);
  assert.equal(snippet("a  b\n c"), "a b c");
  assert.equal(snippet("x".repeat(200), 10).length, 10);
});

test("recipients", () => {
  const allowed = (id: string) => id !== "blocked";
  assert.deepEqual(planRecipients({ sender: "me", to: ["a", "a", "me"], cc: ["a", "b"], allowed }), { ok: true, to: ["a"], cc: ["b"] });
  assert.equal(planRecipients({ sender: "me", to: ["me"], cc: ["b"], allowed }).ok, false);
  assert.equal(planRecipients({ sender: "me", to: ["blocked"], cc: [], allowed }).ok, false);
  assert.equal(planRecipients({ sender: "me", to: Array.from({ length: 201 }, (_, i) => `u${i}`), cc: [], allowed }).ok, false);
});
