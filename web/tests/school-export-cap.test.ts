import { test } from "node:test";
import assert from "node:assert/strict";
import { PERSONAL_EXPORTS } from "../src/lib/export-cap";

test("the whole-school copy counts as a personal-data download", () => {
  assert.ok((PERSONAL_EXPORTS as readonly string[]).includes("school.export"));
});
