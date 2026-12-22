import { test } from "node:test";
import assert from "node:assert/strict";
import { linkState, matchesProfile, mayRequest, normaliseSkills } from "../src/lib/network-rules";

test("normaliseSkills trims, drops duplicates and odd lengths, keeps 15", () => {
  assert.deepEqual(normaliseSkills(" Physics ,  lab   safety, physics, x, Mentoring "), ["Physics", "lab safety", "Mentoring"]);
  assert.equal(normaliseSkills(Array.from({ length: 20 }, (_, i) => `skill ${i}`)).length, 15);
  assert.deepEqual(normaliseSkills(["a".repeat(41), "ok"]), ["ok"]);
});

test("linkState from each side", () => {
  const p = { requesterId: "a", addresseeId: "b", status: "pending" };
  assert.equal(linkState(undefined, "a"), "none");
  assert.equal(linkState(p, "a"), "sent");
  assert.equal(linkState(p, "b"), "received");
  assert.equal(linkState({ ...p, status: "accepted" }, "b"), "connected");
  assert.equal(linkState({ ...p, status: "declined" }, "a"), "declined_by_them");
  assert.equal(linkState({ ...p, status: "declined" }, "b"), "declined_by_me");
});

test("mayRequest: no asking twice, no asking again after a no, but the other side may", () => {
  const p = { requesterId: "a", addresseeId: "b", status: "declined" };
  assert.equal(mayRequest(undefined, "a").ok, true);
  assert.equal(mayRequest(p, "a").ok, false);
  assert.equal(mayRequest(p, "b").ok, true);
  assert.equal(mayRequest({ ...p, status: "pending" }, "b").ok, false);
  assert.equal(mayRequest({ ...p, status: "accepted" }, "a").ok, false);
});

test("matchesProfile needs every word", () => {
  const p = { name: "John Mukasa", headline: "English teacher", skills: ["Literature", "Debate coaching"] };
  assert.equal(matchesProfile(p, "english debate"), true);
  assert.equal(matchesProfile(p, "JOHN"), true);
  assert.equal(matchesProfile(p, "physics"), false);
  assert.equal(matchesProfile(p, ""), true);
});
