import { test } from "node:test";
import assert from "node:assert/strict";
import { accessOpen, canApproveAccess, missingCopies } from "../src/lib/e2e/rules";

test("chat access opens only after approval and until its end time", () => {
  const now = new Date("2026-12-19T12:00:00Z");
  assert.equal(accessOpen({ status: "pending", endsAt: null }, now), false);
  assert.equal(accessOpen({ status: "approved", endsAt: new Date("2026-12-19T12:30:00Z") }, now), true);
  assert.equal(accessOpen({ status: "approved", endsAt: new Date("2026-12-19T11:59:00Z") }, now), false);
  assert.equal(accessOpen({ status: "ended", endsAt: new Date("2026-12-19T13:00:00Z") }, now), false);
  assert.equal(canApproveAccess({ requestedBy: "a", status: "pending" }, "a"), false);
  assert.equal(canApproveAccess({ requestedBy: "a", status: "pending" }, "b"), true);
  assert.equal(canApproveAccess({ requestedBy: "a", status: "approved" }, "b"), false);
});

test("missing key copies after joins and key resets", () => {
  const members = [{ userId: "a", fingerprint: "fa" }, { userId: "b", fingerprint: "fb2" }, { userId: "c", fingerprint: null }, { userId: "d", fingerprint: "fd" }];
  const index = [{ version: 1, userId: "a", fingerprint: "fa" }, { version: 1, userId: "b", fingerprint: "fb1" }, { version: 1, userId: null, fingerprint: "sg" }];
  const m = missingCopies(1, members, index, "sg");
  assert.deepEqual(m.people.map((p) => p.userId), ["b", "d"]); // b reset their key, d joined; c has no key yet
  assert.equal(m.safeguarding, false);
  assert.equal(missingCopies(1, members, index, "sg2").safeguarding, true);
});
