import { test } from "node:test";
import assert from "node:assert/strict";
import { payReference, smsOrderProblem, smsOrderTotal, smsPrice } from "../src/lib/platform-pay-rules";
import { vatSettings } from "../src/lib/billing-rules";

test("SMS price: cleaned, and off until EDUCOM sets one", () => {
  assert.deepEqual(smsPrice(null), { pricePerCredit: 0, minCredits: 100 });
  assert.deepEqual(smsPrice({ pricePerCredit: 35.4, minCredits: 0 }), { pricePerCredit: 35, minCredits: 1 });
  assert.equal(smsOrderProblem(500, smsPrice(null)), "EDUCOM hasn't set a price for SMS credits yet.");
});

test("SMS order limits", () => {
  const p = smsPrice({ pricePerCredit: 35, minCredits: 100 });
  assert.equal(smsOrderProblem(500, p), null);
  assert.match(smsOrderProblem(99, p)!, /between 100 and 100,000/);
  assert.match(smsOrderProblem(100_001, p)!, /between/);
  assert.match(smsOrderProblem(150.5, p)!, /between/);
});

test("SMS order total follows the VAT setting", () => {
  const p = smsPrice({ pricePerCredit: 35, minCredits: 100 });
  assert.deepEqual(smsOrderTotal(1000, p, vatSettings(null)), { subtotal: 35_000, vat: 0, total: 35_000 });
  assert.deepEqual(smsOrderTotal(1000, p, vatSettings({ rate: 18 })), { subtotal: 35_000, vat: 6_300, total: 41_300 });
  assert.deepEqual(smsOrderTotal(1000, p, vatSettings({ rate: 18, pricesIncludeVat: true })), { subtotal: 29_661, vat: 5_339, total: 35_000 });
});

test("payment references", () => {
  assert.match(payReference("sms_credits"), /^SMS-[0-9A-HJKMNP-TV-Z]{8}$/);
  assert.match(payReference("invoice"), /^PAY-[0-9A-HJKMNP-TV-Z]{8}$/);
  assert.notEqual(payReference("invoice"), payReference("invoice"));
});
