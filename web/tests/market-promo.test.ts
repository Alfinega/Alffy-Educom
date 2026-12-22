import { test } from "node:test";
import assert from "node:assert/strict";
import { PROMO_SLOTS, isPromoted, promoOffer, promoRefusal, promotedFirst } from "../src/lib/market-promo";

test("promotion is off unless the school sets a price and days", () => {
  assert.equal(promoOffer(undefined), null);
  assert.equal(promoOffer({ promoPrice: 0, promoDays: 7 }), null);
  assert.deepEqual(promoOffer({ promoPrice: 2000, promoDays: 7 }), { promoPrice: 2000, promoDays: 7 });
});

test("who may promote", () => {
  const ok = { offer: { promoPrice: 2000, promoDays: 7 }, sellerAge: null, status: "live", promoted: false, slotsTaken: 0, balance: 5000, frozen: false };
  assert.equal(promoRefusal(ok), null);
  assert.match(promoRefusal({ ...ok, offer: null })!, /switched/);
  assert.match(promoRefusal({ ...ok, sellerAge: 16 })!, /under 18/);
  assert.match(promoRefusal({ ...ok, status: "pending_review" })!, /live/);
  assert.match(promoRefusal({ ...ok, promoted: true })!, /already/);
  assert.match(promoRefusal({ ...ok, slotsTaken: PROMO_SLOTS })!, /taken/);
  assert.match(promoRefusal({ ...ok, balance: 1999 })!, /Not enough/);
  assert.equal(promoRefusal({ ...ok, sellerAge: 19 }), null);
});

test("promoted listings come first until they end", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const rows = [{ id: "a", promotedUntil: null }, { id: "b", promotedUntil: new Date("2026-12-23T00:00:00Z") }, { id: "c", promotedUntil: new Date("2026-12-21T00:00:00Z") }];
  assert.deepEqual(promotedFirst(rows, now).map((r) => r.id), ["b", "a", "c"]);
  assert.equal(isPromoted(rows[2], now), false);
});
