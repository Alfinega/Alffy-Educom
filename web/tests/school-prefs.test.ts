import { test } from "node:test";
import assert from "node:assert/strict";
import { brandColour, DEFAULT_COLOUR, emailPrefs, methodsAccepted, readableOnWhite, welcomeEmail } from "../src/lib/school-prefs";

test("a school colour must be #rrggbb", () => {
  assert.equal(brandColour({ branding: { colour: "#1A7F37" } }), "#1a7f37");
  assert.equal(brandColour({ branding: { colour: "red" } }), DEFAULT_COLOUR);
  assert.equal(brandColour({}), DEFAULT_COLOUR);
});

test("light colours are flagged as hard to read under white text", () => {
  assert.equal(readableOnWhite("#0b1f3a"), true);
  assert.equal(readableOnWhite("#ffee88"), false);
});

test("emails show the school's name but keep EDUCOM's sending address", () => {
  const p = emailPrefs({ name: "Light High School", email: "office@lhs.test", settings: {} });
  assert.deepEqual(p, { fromName: "Light High School via EDUCOM", replyTo: "office@lhs.test" });
  const q = emailPrefs({ name: "X", email: null, settings: { communication: { fromName: 'Bursar "LHS" <x>', replyTo: "bursar@lhs.test" } } });
  assert.deepEqual(q, { fromName: "Bursar LHS x via EDUCOM", replyTo: "bursar@lhs.test" });
});

test("a school takes every payment method unless it chose", () => {
  assert.deepEqual(methodsAccepted({}), ["mtn_momo", "airtel_money", "bank", "cash"]);
  assert.deepEqual(methodsAccepted({ payments: { methods: ["cash"] } }), ["cash"]);
});

test("the welcome email never carries a password", () => {
  const w = welcomeEmail({ schoolName: "Light High School", code: "LHS-001", adminName: "Ann", signInUrl: "https://educom.alfinega.com/login", trialEndsOn: "2027-01-31", newAccount: true });
  assert.match(w.text, /LHS-001/);
  assert.match(w.text, /never sent by email/);
  assert.match(w.text, /31 January 2027/);
  assert.doesNotMatch(w.text, /password: /i);
});
