import { test } from "node:test";
import assert from "node:assert/strict";
import { arrivalStatus, deviceRefusal, kampala, normCode, readPunch } from "../src/lib/device-rules";

test("time and status", () => {
  assert.deepEqual(kampala(new Date("2026-12-22T04:59:00Z")), { date: "2026-12-22", time: "07:59" });
  assert.deepEqual(kampala(new Date("2026-12-22T22:30:00Z")), { date: "2026-12-23", time: "01:30" });
  assert.equal(arrivalStatus("07:59", "08:00"), "present");
  assert.equal(arrivalStatus("08:00", "08:00"), "present");
  assert.equal(arrivalStatus("08:01", "08:00"), "late");
  assert.equal(normCode(" adm/2023 0010 "), "ADM/20230010");
});

test("reading punches", () => {
  const now = new Date("2026-12-22T09:00:00Z");
  const ok = readPunch({ code: "ADM-1", at: "2026-12-22T08:10:00+03:00", direction: "in" }, now);
  assert.ok(ok.ok && ok.code === "ADM-1" && ok.direction === "in" && ok.at.toISOString() === "2026-12-22T05:10:00.000Z");
  const unix = readPunch({ code: 1234, at: Math.floor(now.getTime() / 1000) - 60 }, now);
  assert.ok(unix.ok && unix.code === "1234" && unix.direction === "unknown");
  assert.equal(readPunch({ code: "A", at: "2026-12-22T08:10:00", direction: "in" }, now).ok, false); // no zone
  assert.deepEqual((readPunch({ code: "A", at: "2026-12-22T10:00:00Z" }, now) as { outcome: string }).outcome, "in_future");
  assert.deepEqual((readPunch({ code: "A", at: "2026-12-10T10:00:00Z" }, now) as { outcome: string }).outcome, "too_old");
  assert.equal(readPunch({ code: "", at: "2026-12-22T08:00:00Z" }, now).ok, false);
  assert.equal(readPunch({ code: "A", at: "nonsense" }, now).ok, false);
  const out = readPunch({ code: "A", at: "2026-12-22T08:00:00Z", direction: "1" }, now);
  assert.ok(out.ok && out.direction === "out");
});

test("device form", () => {
  assert.equal(deviceRefusal({ name: "Main gate", lateAfter: "08:00", audience: "both" }), null);
  assert.match(deviceRefusal({ name: " ", lateAfter: "08:00", audience: "both" })!, /name/);
  assert.match(deviceRefusal({ name: "Gate", lateAfter: "8am", audience: "both" })!, /HH:MM/);
  assert.match(deviceRefusal({ name: "Gate", lateAfter: "24:00", audience: "both" })!, /HH:MM/);
  assert.match(deviceRefusal({ name: "Gate", lateAfter: "08:00", audience: "parents" })!, /students, staff or both/);
});
