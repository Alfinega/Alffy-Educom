import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_EXPORTS_PER_DAY, exportAllowed, exportCap } from "../src/lib/export-cap";

test("the cap defaults to 20 and stays between 1 and 500", () => {
  assert.equal(exportCap(undefined), DEFAULT_EXPORTS_PER_DAY);
  assert.equal(exportCap(null), 20);
  assert.equal(exportCap(5), 5);
  assert.equal(exportCap(0), 1);
  assert.equal(exportCap(10_000), 500);
  assert.equal(exportCap(2.5), 20);
});

test("downloads are allowed until the cap is reached", () => {
  assert.equal(exportAllowed(0, 3), true);
  assert.equal(exportAllowed(2, 3), true);
  assert.equal(exportAllowed(3, 3), false);
});
