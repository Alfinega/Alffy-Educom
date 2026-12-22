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

import { ageOn, under13Problem } from "../src/lib/consent-rules";

test("age on a date counts the birthday", () => {
  assert.equal(ageOn("2014-01-01", "2026-12-31"), 12);
  assert.equal(ageOn("2014-01-01", "2027-01-01"), 13);
  assert.equal(ageOn("2013-12-22", "2026-12-22"), 13);
  assert.equal(ageOn("2013-12-23", "2026-12-22"), 12);
});

test("under-13 sign-in needs data protection consent", () => {
  assert.match(under13Problem("2015-05-01", { dataPrivacy: false }, "2026-12-22") ?? "", /under 13/);
  assert.match(under13Problem("2015-05-01", null, "2026-12-22") ?? "", /under 13/);
  assert.equal(under13Problem("2015-05-01", { dataPrivacy: true }, "2026-12-22"), null);
  assert.equal(under13Problem("2010-05-01", { dataPrivacy: false }, "2026-12-22"), null);
  assert.equal(under13Problem(null, null, "2026-12-22"), null);
});
