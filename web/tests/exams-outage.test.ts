import { test } from "node:test";
import assert from "node:assert/strict";
import { deadline, outageMinutes, reopensAfterOutage } from "../src/lib/exams";

const t = (hm: string) => new Date(`2027-03-01T${hm}:00+03:00`);

test("outage minutes: only the overlap with the student's own exam time, rounded up", () => {
  const e = { opensAt: t("09:00"), closesAt: t("12:00"), durationMin: 60, graceMin: 10 };
  const a = { startedAt: t("09:10"), extraMin: 0 };
  const d = deadline(e, a); // 10:10
  assert.equal(outageMinutes(a.startedAt, d, { startedAt: t("09:30"), endedAt: t("09:45") }), 15);
  assert.equal(outageMinutes(a.startedAt, d, { startedAt: t("08:50"), endedAt: t("09:20") }), 10, "only after the student started");
  assert.equal(outageMinutes(a.startedAt, d, { startedAt: t("10:00"), endedAt: t("10:30") }), 10, "only until their deadline");
  assert.equal(outageMinutes(a.startedAt, d, { startedAt: t("10:30"), endedAt: t("11:00") }), 0);
  assert.equal(outageMinutes(a.startedAt, d, { startedAt: t("09:30"), endedAt: new Date(t("09:30").getTime() + 61_000) }), 2);
});

test("only attempts the system submitted during the outage are reopened", () => {
  const o = { startedAt: t("09:30"), endedAt: t("09:45") };
  assert.ok(reopensAfterOutage({ submittedAt: t("09:40"), autoSubmitted: true }, o, 10));
  assert.ok(reopensAfterOutage({ submittedAt: t("09:54"), autoSubmitted: true }, o, 10), "within grace after the outage");
  assert.ok(!reopensAfterOutage({ submittedAt: t("09:56"), autoSubmitted: true }, o, 10));
  assert.ok(!reopensAfterOutage({ submittedAt: t("09:40"), autoSubmitted: false }, o, 10), "a student's own submission stays");
  assert.ok(!reopensAfterOutage({ submittedAt: null, autoSubmitted: false }, o, 10));
});
