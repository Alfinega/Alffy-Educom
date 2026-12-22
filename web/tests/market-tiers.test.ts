import { test } from "node:test";
import assert from "node:assert/strict";
import { mayReadDigital, needsReview, shownTier, tierOf } from "../src/lib/market-tiers";

test("tierOf moves sellers up with clean sales", () => {
  assert.equal(tierOf({ settled: 0, lostDisputes: 0, lostRecent: 0 }), "new");
  assert.equal(tierOf({ settled: 3, lostDisputes: 0, lostRecent: 0 }), "trusted");
  assert.equal(tierOf({ settled: 20, lostDisputes: 1, lostRecent: 0 }), "top");
  assert.equal(tierOf({ settled: 20, lostDisputes: 2, lostRecent: 0 }), "trusted");
  assert.equal(tierOf({ settled: 9, lostDisputes: 1, lostRecent: 1 }), "trusted");
  assert.equal(tierOf({ settled: 5, lostDisputes: 1, lostRecent: 1 }), "new");
});

test("two lost disputes in 90 days puts a seller under review", () => {
  assert.equal(tierOf({ settled: 50, lostDisputes: 2, lostRecent: 2 }), "watch");
  assert.equal(needsReview(false, "watch"), true);
  assert.equal(needsReview(false, "top"), false);
  assert.equal(needsReview(true, "top"), true);
});

test("digital content is for the seller, managers and buyers who paid", () => {
  assert.equal(mayReadDigital("s", "s", false, []), true);
  assert.equal(mayReadDigital("m", "s", true, []), true);
  assert.equal(mayReadDigital("b", "s", false, ["PENDING"]), false);
  assert.equal(mayReadDigital("b", "s", false, ["VOIDED", "CAPTURED"]), true);
  assert.equal(mayReadDigital("b", "s", false, ["REFUNDED"]), false);
  assert.equal(mayReadDigital("x", "s", false, []), false);
});

test("a seller under watch shows no tier to buyers", () => {
  assert.equal(shownTier("watch", "buyer", "seller", false), "");
  assert.equal(shownTier("watch", "seller", "seller", false), "watch");
  assert.equal(shownTier("watch", "boss", "seller", true), "watch");
  assert.equal(shownTier("top", "buyer", "seller", false), "top");
});
