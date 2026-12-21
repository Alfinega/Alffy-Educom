import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanMuted, mutedFromForm, wantsNotice, NOTICE_TOPICS } from "../src/lib/notice-topics";

test("everything arrives by default; a muted topic doesn't", () => {
  assert.equal(wantsNotice(null, "fees"), true);
  assert.equal(wantsNotice([], "chat"), true);
  assert.equal(wantsNotice(["chat"], "chat"), false);
  assert.equal(wantsNotice(["chat"], "fees"), true);
});

test("notices without a topic (security, approvals) always arrive", () => {
  assert.equal(wantsNotice(NOTICE_TOPICS.map((t) => t.key), undefined), true);
});

test("the form's unticked boxes become the muted list", () => {
  const ticked = new Set(["topic-announcements", "topic-fees"]);
  const muted = mutedFromForm({ has: (n) => ticked.has(n) });
  assert.ok(!muted.includes("announcements") && !muted.includes("fees"));
  assert.ok(muted.includes("chat") && muted.includes("events"));
  assert.equal(muted.length, NOTICE_TOPICS.length - 2);
});

test("unknown values read back from the database are dropped", () => {
  assert.deepEqual(cleanMuted(["chat", "security", 5, "nonsense"]), ["chat"]);
  assert.deepEqual(cleanMuted(null), []);
});
