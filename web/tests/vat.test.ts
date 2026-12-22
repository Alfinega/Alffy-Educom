import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_VAT, modulesLeftOut, vatSettings, vatSplit } from "../src/lib/billing-rules";

test("no VAT leaves the price as it is", () => {
  assert.deepEqual(vatSplit(150_000, DEFAULT_VAT), { subtotal: 150_000, vat: 0, total: 150_000 });
});

test("VAT added on top at 18%", () => {
  assert.deepEqual(vatSplit(100_000, { rate: 18, pricesIncludeVat: false, tin: null }), { subtotal: 100_000, vat: 18_000, total: 118_000 });
});

test("VAT already in the price at 18%", () => {
  const r = vatSplit(118_000, { rate: 18, pricesIncludeVat: true, tin: null });
  assert.deepEqual(r, { subtotal: 100_000, vat: 18_000, total: 118_000 });
  const odd = vatSplit(150_000, { rate: 18, pricesIncludeVat: true, tin: null });
  assert.equal(odd.subtotal + odd.vat, 150_000);
  assert.equal(odd.subtotal, 127_119);
});

test("vatSettings clamps and fills", () => {
  assert.deepEqual(vatSettings(undefined), DEFAULT_VAT);
  assert.deepEqual(vatSettings({ rate: 99, pricesIncludeVat: true, tin: "  1000123456 " }), { rate: 50, pricesIncludeVat: true, tin: "1000123456" });
  assert.equal(vatSettings({ rate: -3 }).rate, 0);
});

test("plan modules: empty means everything", () => {
  assert.deepEqual(modulesLeftOut([], ["chat", "feed"]), []);
  assert.deepEqual(modulesLeftOut(["chat"], ["chat", "feed", "library"]), ["feed", "library"]);
});
