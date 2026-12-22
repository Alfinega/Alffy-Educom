import { test } from "node:test";
import assert from "node:assert/strict";
import { describeChanges, hasChanges, proposedChanges, slipOpen, slipTally } from "../src/lib/parent-requests";
import { profileChangeFormSchema, slipAnswerSchema } from "../src/lib/validation";

const cur = { guardian: { name: "Sarah Nakato", phone: "+256772000001", email: "sarah@example.test", occupation: null }, studentPhone: null, health: { allergies: "None" } };

test("only filled-in fields that differ become changes", () => {
  const c = proposedChanges({ guardianName: "Sarah Nakato", guardianPhone: "+256772000009", allergies: "Peanuts", conditions: "" }, cur);
  assert.deepEqual(c, { guardian: { phone: "+256772000009" }, health: { allergies: "Peanuts" } });
  assert.equal(hasChanges(c), true);
});

test("nothing new means no request", () => {
  const c = proposedChanges({ guardianEmail: "sarah@example.test", allergies: "None" }, cur);
  assert.equal(hasChanges(c), false);
});

test("changes are described in plain words", () => {
  assert.deepEqual(describeChanges({ guardian: { phone: "+256772000009" } }, { allergies: "Peanuts" }), [{ label: "Your phone", value: "+256772000009" }, { label: "Allergies", value: "Peanuts" }]);
});

test("the form checks phone numbers and emails, and blank means leave it", () => {
  const ok = profileChangeFormSchema.safeParse({ studentId: "8d6883a2-5390-4cf0-a5ef-7d469db34dfc", guardianPhone: "0772 000 009", guardianEmail: "", allergies: "" });
  assert.equal(ok.success, true);
  assert.equal(ok.success && ok.data.guardianPhone, "+256772000009");
  assert.equal(ok.success && ok.data.guardianEmail, undefined);
  assert.equal(profileChangeFormSchema.safeParse({ studentId: "8d6883a2-5390-4cf0-a5ef-7d469db34dfc", guardianPhone: "12345" }).success, false);
});

test("a slip takes answers until the end of its due day, unless closed", () => {
  assert.equal(slipOpen({ dueOn: "2026-12-22", closedAt: null }, "2026-12-22"), true);
  assert.equal(slipOpen({ dueOn: "2026-12-22", closedAt: null }, "2026-12-23"), false);
  assert.equal(slipOpen({ dueOn: "2026-12-30", closedAt: new Date() }, "2026-12-22"), false);
});

test("answers are counted with who is still to answer", () => {
  assert.deepEqual(slipTally([{ answer: "yes" }, { answer: "yes" }, { answer: "no" }], 12), { yes: 2, no: 1, waiting: 9 });
});

test("a signature needs the parent's typed name", () => {
  assert.equal(slipAnswerSchema.safeParse({ slipId: "8d6883a2-5390-4cf0-a5ef-7d469db34dfc", studentId: "8d6883a2-5390-4cf0-a5ef-7d469db34dfc", answer: "yes", signedName: "" }).success, false);
});
