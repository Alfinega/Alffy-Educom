import { test } from "node:test";
import assert from "node:assert/strict";
import { campusCode, campusLimit, feeItemApplies, inCampus } from "../src/lib/campus-rules";

test("campus limit: school-wide roles and EDUCOM staff see every campus", () => {
  assert.equal(campusLimit([{ role: "institution_admin", campusId: null }], null), null);
  assert.equal(campusLimit([{ role: "hod", campusId: "a" }], "system_admin"), null);
  assert.equal(campusLimit([{ role: "hod", campusId: "a" }, { role: "staff", campusId: null }], null), null, "one school-wide role is enough");
  assert.equal(campusLimit([{ role: "parent", campusId: null }], null), null, "parents are scoped by their children instead");
});

test("campus limit: staff tied to campuses see only those", () => {
  assert.deepEqual(campusLimit([{ role: "institution_admin", campusId: "a" }], null), ["a"]);
  assert.deepEqual(campusLimit([{ role: "hod", campusId: "a" }, { role: "staff", campusId: "b" }, { role: "staff", campusId: "a" }], null), ["a", "b"]);
  assert.deepEqual(campusLimit([{ role: "staff", campusId: "a" }, { role: "parent", campusId: null }], null), ["a"], "a parent role does not widen staff scope");
});

test("classes with no campus are shared; others follow the limit", () => {
  assert.ok(inCampus("a", null));
  assert.ok(inCampus(null, ["a"]));
  assert.ok(inCampus("a", ["a", "b"]));
  assert.ok(!inCampus("c", ["a", "b"]));
});

test("campus codes", () => {
  assert.equal(campusCode("Ntinda campus"), "NC");
  assert.equal(campusCode("Ntinda campus", " ntd-1 "), "NTD-1");
  assert.equal(campusCode("Kira"), "KX");
  assert.equal(campusCode("A very long campus name with many words in it today"), "AVLCNWMWIIT");
});

test("fee items for every campus apply to all; campus items only to that campus", () => {
  assert.ok(feeItemApplies({ campusId: null }, "a"));
  assert.ok(feeItemApplies({ campusId: "a" }, "a"));
  assert.ok(!feeItemApplies({ campusId: "a" }, "b"));
  assert.ok(!feeItemApplies({ campusId: "a" }, null));
});

test("pickCampus keeps campus-limited staff to their own campuses", async () => {
  const { pickCampus } = await import("../src/lib/campus-rules");
  assert.deepEqual(pickCampus(null, null), { campusId: null });
  assert.deepEqual(pickCampus("a", null), { campusId: "a" });
  assert.deepEqual(pickCampus(null, ["a"]), { campusId: "a" });
  assert.deepEqual(pickCampus("a", ["a", "b"]), { campusId: "a" });
  assert.ok("error" in pickCampus("c", ["a"]));
  assert.ok("error" in pickCampus(null, ["a", "b"]));
});
