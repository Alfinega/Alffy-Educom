import { test } from "node:test";
import assert from "node:assert/strict";
import { crossBuyRefusal, offerRefusal, orderVisible } from "../src/lib/market-cross";

test("an order is seen by its own school and by the buyer in another school", () => {
  const p = { schoolId: "A", buyerSchoolId: "B", buyerId: "u" };
  assert.equal(orderVisible(p, "A", "anyone"), true);
  assert.equal(orderVisible(p, "B", "u"), true);
  assert.equal(orderVisible(p, "B", "someone-else"), false);
  assert.equal(orderVisible({ ...p, buyerSchoolId: null }, "B", "u"), false);
});

test("only adults' digital items go to other schools", () => {
  assert.equal(offerRefusal({ schoolOn: true, kind: "digital", sellerAge: null }), null);
  assert.match(offerRefusal({ schoolOn: false, kind: "digital", sellerAge: null })!, /joined/);
  assert.match(offerRefusal({ schoolOn: true, kind: "physical", sellerAge: null })!, /digital/);
  assert.match(offerRefusal({ schoolOn: true, kind: "digital", sellerAge: 17 })!, /under 18/);
});

test("both schools must have joined", () => {
  const ok = { buyerSchoolOn: true, sellerSchoolOn: true, crossSchool: true, kind: "digital", sellerIsMinor: false, status: "live" };
  assert.equal(crossBuyRefusal(ok), null);
  assert.match(crossBuyRefusal({ ...ok, buyerSchoolOn: false })!, /joined/);
  for (const bad of [{ sellerSchoolOn: false }, { crossSchool: false }, { kind: "physical" }, { sellerIsMinor: true }, { status: "removed" }]) assert.match(crossBuyRefusal({ ...ok, ...bad })!, /no longer/);
});
