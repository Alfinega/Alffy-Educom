import { test } from "node:test";
import assert from "node:assert/strict";
import { consentChange, consentFlags } from "../src/lib/consent-rules";

test("media consent changes straight away, either way", () => {
  assert.equal(consentChange("media", false), "set");
  assert.equal(consentChange("media", true), "set");
});

test("withdrawing records or storage consent becomes a request; giving it back is immediate", () => {
  assert.equal(consentChange("dataPrivacy", false), "request");
  assert.equal(consentChange("crossBorderStorage", false), "request");
  assert.equal(consentChange("dataPrivacy", true), "set");
  assert.equal(consentChange("crossBorderStorage", true), "set");
});

test("enrolment is the office's to change", () => {
  assert.equal(consentChange("enrolment", false), "office");
  assert.equal(consentChange("enrolment", true), "office");
});

test("staff warnings follow the consents", () => {
  assert.deepEqual(consentFlags(null), ["No consent recorded"]);
  assert.deepEqual(consentFlags({ enrolment: true, dataPrivacy: true, media: true, crossBorderStorage: true }), []);
  assert.deepEqual(consentFlags({ enrolment: true, dataPrivacy: true, media: false, crossBorderStorage: false }), ["No photos or videos", "Cross-border storage not agreed"]);
});
