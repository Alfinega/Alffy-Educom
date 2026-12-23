import { test } from "node:test";
import assert from "node:assert/strict";
import { tNotice, translator } from "../src/lib/i18n-dict";
import { smsCredits } from "../src/lib/messaging-credits";

test("stored English notifications are shown in the reader's language, values kept (C-EDU-105)", () => {
  const sw = translator("sw"), ar = translator("ar");
  assert.equal(tNotice(sw, "Payment received: UGX 50,000"), "Malipo yamepokelewa: UGX 50,000");
  assert.equal(tNotice(ar, "Your password was changed"), "تم تغيير كلمة المرور");
  assert.equal(tNotice(sw, "Ann was marked absent today"), "Ann ameandikwa hayupo leo");
  assert.equal(tNotice(sw, "Waiting for you: Leave requests to decide (2)").startsWith("Inakusubiri: "), true);
  assert.equal(tNotice(sw, "Something a person typed"), "Something a person typed");
  assert.equal(tNotice(translator("en"), "Payment received: UGX 50,000"), "Payment received: UGX 50,000");
});

test("SMS credits follow how messages are billed: Unicode text holds fewer characters", () => {
  assert.equal(smsCredits("a".repeat(160)), 1);
  assert.equal(smsCredits("a".repeat(161)), 2);
  assert.equal(smsCredits("é".repeat(160)), 1);
  assert.equal(smsCredits("م".repeat(70)), 1);
  assert.equal(smsCredits("م".repeat(71)), 2);
});
