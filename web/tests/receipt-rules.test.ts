import { test } from "node:test";
import assert from "node:assert/strict";
import { initials, receiptSettings } from "../src/lib/receipt-rules";
import { cleanCode, codeMatches, receiptCode } from "../src/lib/receipt-code";

test("receipt designer: older settings get the new defaults, and a bad paper falls back to A4", () => {
  const r = receiptSettings({ header: "Box 1", footer: "", showBalance: false, showLines: true });
  assert.equal(r.paper, "a4");
  assert.equal(r.showCheckCode, true);
  assert.equal(r.showBalance, false);
  assert.equal(receiptSettings({ paper: "letter" as never }).paper, "a4");
  assert.equal(receiptSettings({ paper: "thermal" }).paper, "thermal");
});

test("receipt check codes are fixed per payment, differ between payments and secrets, and use safe letters", () => {
  const a = receiptCode("11111111-1111-1111-1111-111111111111", "s1");
  assert.match(a, /^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
  assert.equal(receiptCode("11111111-1111-1111-1111-111111111111", "s1"), a);
  assert.notEqual(receiptCode("22222222-2222-2222-2222-222222222222", "s1"), a);
  assert.notEqual(receiptCode("11111111-1111-1111-1111-111111111111", "s2"), a);
});

test("receipt check codes match however they were typed", () => {
  assert.equal(cleanCode(" ab0c1-xyz9q "), "AB0C1XYZ9Q");
  assert.equal(cleanCode("o-il"), "011");
  assert.ok(codeMatches("ab0c1 xyz9q", "AB0C1-XYZ9Q"));
  assert.ok(codeMatches("AB0C1-XYZ9Q", "ABOC1-XYZ9Q") === true);
  assert.equal(codeMatches("AB0C1", "AB0C1-XYZ9Q"), false);
  assert.equal(codeMatches("", ""), false);
});

test("receipt initials", () => {
  assert.equal(initials("Esther", "Nakato"), "E. N.");
  assert.equal(initials(" ", "Nakato"), "N.");
});
