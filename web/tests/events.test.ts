import { test } from "node:test";
import assert from "node:assert/strict";
import { fromKampala, kampalaDay, monthGrid, occurrences, shiftMonth, monthParam } from "../src/lib/events";

test("uses Kampala days, not UTC days", () => {
    assert.equal(kampalaDay(new Date("2026-12-19T22:30:00Z")), "2026-12-20");
    assert.equal(fromKampala("2026-12-20", "08:00").toISOString(), "2026-12-20T05:00:00.000Z");
  });
test("a one-off event happens once", () => {
    const ev = { startsAt: fromKampala("2027-02-10", "09:00"), repeat: "none" as const, repeatUntil: null };
    assert.deepEqual(occurrences(ev, "2027-02-01", "2027-02-28"), ["2027-02-10"]);
    assert.deepEqual(occurrences(ev, "2027-03-01", "2027-03-31"), []);
  });
test("weekly repeats on the same weekday until the end date", () => {
    const ev = { startsAt: fromKampala("2027-02-01", "16:00"), repeat: "weekly" as const, repeatUntil: "2027-02-20" };
    assert.deepEqual(occurrences(ev, "2027-01-01", "2027-03-31"), ["2027-02-01", "2027-02-08", "2027-02-15"]);
    assert.deepEqual(occurrences(ev, "2027-02-09", "2027-02-28"), ["2027-02-15"]);
  });
test("monthly skips months without that day", () => {
    const ev = { startsAt: fromKampala("2027-01-31", "10:00"), repeat: "monthly" as const, repeatUntil: "2027-06-30" };
    assert.deepEqual(occurrences(ev, "2027-01-01", "2027-12-31"), ["2027-01-31", "2027-03-31", "2027-05-31"]);
  });
test("a cancelled event has no days, and repeats stop after two years", () => {
    assert.deepEqual(occurrences({ startsAt: fromKampala("2027-01-04"), repeat: "weekly", repeatUntil: null, cancelledAt: new Date() }, "2027-01-01", "2027-12-31"), []);
    const forever = occurrences({ startsAt: fromKampala("2027-01-04"), repeat: "weekly", repeatUntil: null }, "2027-01-01", "2035-01-01");
    assert.equal(forever.length, 105);
    assert.equal(forever.at(-1)! <= "2029-01-04", true);
  });
test("month grid starts on Monday and covers the month", () => {
    const g = monthGrid("2027-02");
    assert.equal(g[0][0], "2027-02-01"); // 1 Feb 2027 is a Monday
    assert.equal(g.every((w) => w.length === 7), true);
    assert.ok(g.flat().includes("2027-02-28"));
    assert.equal(monthGrid("2026-12")[0][0], "2026-11-30");
  });
test("month navigation and parameters", () => {
    assert.equal(shiftMonth("2026-12", 1), "2027-01");
    assert.equal(shiftMonth("2027-01", -1), "2026-12");
    assert.match(monthParam("2027-13"), /^\d{4}-\d{2}$/);
    assert.equal(monthParam("2027-03"), "2027-03");
  });
