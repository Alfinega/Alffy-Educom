import { test } from "node:test";
import assert from "node:assert/strict";
import { CONSENT_FIELDS, answersFrom, consentChange, consentFlags, consentStates, mayChat, mayKeepHealth, officeRefusal, refusesAbroad, toConfirm, type AnswerRecord } from "../src/lib/consent-rules";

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
  const yes = { enrolment: true, dataPrivacy: true, crossBorderStorage: true, healthDetails: true, chatClasses: true, media: true };
  assert.deepEqual(consentFlags(yes), []);
  assert.deepEqual(consentFlags({ ...yes, media: false, crossBorderStorage: false }), ["No photos or videos", "Storage abroad not agreed"]);
  assert.deepEqual(consentFlags({ ...yes, healthDetails: false, chatClasses: false }), ["No health details to be added", "No chat or live classes"]);
  // A record from before the new questions: nothing is lost, and what was never asked reads as missing.
  assert.deepEqual(consentFlags({ enrolment: true, dataPrivacy: true, media: false, crossBorderStorage: false }), ["No photos or videos", "Storage abroad not agreed", "Consent answers missing"]);
  assert.deepEqual(consentFlags(yes, []), ["Not yet confirmed by the parent"]);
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

const parent = (answers: AnswerRecord["answers"], day = 1): AnswerRecord => ({ source: "parent", answers, recordedByName: "Rose Nakato", createdAt: new Date(Date.UTC(2027, 0, day)) });
const school = (answers: AnswerRecord["answers"], day = 1): AnswerRecord => ({ ...parent(answers, day), source: "school", recordedByName: "Office" });
const statusOf = (c: Parameters<typeof consentStates>[0], r: AnswerRecord[]) => Object.fromEntries(consentStates(c, r).map((x) => [x.field, x.status]));

test("an answer counts as confirmed only when the parent gave it (C-EDU-133)", () => {
  const c = { enrolment: true, dataPrivacy: true, crossBorderStorage: null, healthDetails: true, chatClasses: false, media: true };
  assert.equal(statusOf(c, []).dataPrivacy, "unconfirmed", "records kept before this stay as they are and need confirming");
  assert.equal(statusOf(c, [school({ dataPrivacy: true })]).dataPrivacy, "unconfirmed", "a staff tick is not the parent's answer");
  assert.equal(statusOf(c, [parent({ dataPrivacy: true })]).dataPrivacy, "confirmed");
  assert.equal(statusOf(c, []).crossBorderStorage, "missing");
  assert.equal(statusOf(c, [parent({ dataPrivacy: true }, 1), parent({ dataPrivacy: false }, 2)]).dataPrivacy, "disputed", "the latest answer decides");
  const st = consentStates(c, [parent({ media: true })]).find((x) => x.field === "media")!;
  assert.equal(st.by, "Rose Nakato");
  assert.equal(st.at!.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(toConfirm(consentStates(c, [parent({ media: true, chatClasses: false })])).length, CONSENT_FIELDS.length - 2);
});

test("no answer is never a yes, and only a no turns health details and chat off", () => {
  assert.equal(refusesAbroad({ crossBorderStorage: null }), true);
  assert.equal(refusesAbroad({ crossBorderStorage: false }), true);
  assert.equal(refusesAbroad({ crossBorderStorage: true }), false);
  assert.equal(mayChat(null), true);
  assert.equal(mayChat({ chatClasses: null }), true);
  assert.equal(mayChat({ chatClasses: false }), false);
  assert.equal(mayKeepHealth({}), true);
  assert.equal(mayKeepHealth({ healthDetails: false }), false);
  assert.deepEqual(answersFrom({ consentMedia: "yes", consentDataPrivacy: "no", consentEnrolment: "on", consentChatClasses: "" }), { enrolment: null, dataPrivacy: false, crossBorderStorage: null, healthDetails: null, chatClasses: null, media: true });
});

test("the office can't overturn a parent's own no", () => {
  const st = (r: AnswerRecord[], v: boolean | null) => consentStates({ media: v, dataPrivacy: v }, r).find((x) => x.field === "media");
  assert.match(officeRefusal("media", true, st([parent({ media: false })], false)) ?? "", /only they can change it/);
  assert.match(officeRefusal("media", true, st([parent({ media: false })], true)) ?? "", /only they can change it/);
  assert.equal(officeRefusal("media", true, st([school({ media: false })], false)), null);
  assert.equal(officeRefusal("media", false, st([parent({ media: true })], true)), null);
  assert.match(officeRefusal("enrolment", false, undefined) ?? "", /status/);
});
