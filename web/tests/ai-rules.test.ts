import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_SCHOOL_DEFAULT, aiRefusal, cleanSchoolAi, inputRefusal, systemPrompt, titleFrom } from "../src/lib/ai-rules";

test("who may use the AI workspace", () => {
  const school = { ...AI_SCHOOL_DEFAULT, staff: true, students: true, dailyLimit: 5 };
  const base = { configured: true, platform: { enabled: true }, school, audience: "staff" as const, usedToday: 0 };
  assert.equal(aiRefusal(base), null);
  assert.match(aiRefusal({ ...base, configured: false })!, /isn't switched on for EDUCOM/);
  assert.match(aiRefusal({ ...base, platform: { enabled: false } })!, /isn't switched on for EDUCOM/);
  assert.match(aiRefusal({ ...base, platform: null })!, /isn't switched on/);
  assert.match(aiRefusal({ ...base, audience: null })!, /isn't part of your account/);
  assert.match(aiRefusal({ ...base, audience: "parent" })!, /for parents/);
  assert.equal(aiRefusal({ ...base, audience: "student" }), null);
  assert.match(aiRefusal({ ...base, audience: "student", crossBorderRefused: true })!, /outside Uganda/);
  assert.match(aiRefusal({ ...base, usedToday: 5 })!, /today's 5 questions/);
  assert.match(aiRefusal({ ...base, school: AI_SCHOOL_DEFAULT })!, /for staff/);
});

test("settings, input, prompts", () => {
  assert.deepEqual(cleanSchoolAi({ staff: true, dailyLimit: 9999 }), { staff: true, students: false, parents: false, dailyLimit: 500 });
  assert.equal(cleanSchoolAi({ dailyLimit: 0 }).dailyLimit, 1);
  assert.equal(cleanSchoolAi(null).dailyLimit, 30);
  assert.equal(inputRefusal("  "), "Write something first.");
  assert.match(inputRefusal("x".repeat(8001))!, /8,000/);
  assert.equal(inputRefusal("hello"), null);
  assert.equal(titleFrom("a  b\nc"), "a b c");
  assert.equal(titleFrom("x".repeat(100)).length, 80);
  const kid = systemPrompt("tutor", "student", true, "Demo School");
  assert.match(kid, /under 18/); assert.match(kid, /Do not just give the final answer/); assert.match(kid, /Demo School/);
  assert.doesNotMatch(systemPrompt("assistant", "staff", false, "X"), /under 18/);
  assert.match(systemPrompt("writing", "student", true, "X"), /Do not write new content for an assignment/);
});
