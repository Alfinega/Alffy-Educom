import { test } from "node:test";
import assert from "node:assert/strict";
import { eligible, parseOptions, pollState, resultsVisible, tally } from "../src/lib/voting";
import { attendanceRate, pct, schoolDays } from "../src/lib/analytics";
import { permsFor } from "../src/lib/rbac";
import { parseAccent, parseMode } from "../src/lib/theme";

const at = (h: number) => new Date(Date.UTC(2026, 11, 12, h));
const poll = (o: Partial<{ showResults: string; cancelledAt: Date | null; audience: string }> = {}) => ({ opensAt: at(8), closesAt: at(16), cancelledAt: null, showResults: "after_close", audience: "everyone", ...o });

test("A poll is scheduled, then open, then closed; cancelling wins", () => {
  assert.equal(pollState(poll(), at(7)), "scheduled");
  assert.equal(pollState(poll(), at(8)), "open");
  assert.equal(pollState(poll(), at(16)), "closed");
  assert.equal(pollState(poll({ cancelledAt: at(9) }), at(10)), "cancelled");
});

test("Results stay hidden until close unless the poll is live; cancelled never shows", () => {
  assert.ok(!resultsVisible(poll(), at(10)));
  assert.ok(resultsVisible(poll(), at(17)));
  assert.ok(resultsVisible(poll({ showResults: "live" }), at(10)));
  assert.ok(!resultsVisible(poll({ showResults: "live" }), at(7)));
  assert.ok(!resultsVisible(poll({ cancelledAt: at(9) }), at(17)));
});

test("Only the chosen audience can vote", () => {
  assert.ok(eligible("everyone", ["parent"]));
  assert.ok(!eligible("everyone", []));
  assert.ok(eligible("staff", ["hod"]) && eligible("staff", ["institution_admin"]));
  assert.ok(!eligible("staff", ["student"]));
  assert.ok(eligible("students", ["student"]) && !eligible("students", ["parent", "staff"]));
  assert.ok(eligible("parents", ["staff", "parent"]));
});

test("Tally ranks options, gives shares and marks ties as winners", () => {
  const opts = [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }];
  const t = tally(opts, [{ optionId: "b" }, { optionId: "b" }, { optionId: "a" }]);
  assert.equal(t.total, 3);
  assert.deepEqual(t.rows.map((r) => r.id), ["b", "a", "c"]);
  assert.equal(t.rows[0].pct, 66.7);
  assert.deepEqual(t.rows.filter((r) => r.winner).map((r) => r.id), ["b"]);
  const tie = tally(opts, [{ optionId: "a" }, { optionId: "c" }]);
  assert.deepEqual(tie.rows.filter((r) => r.winner).map((r) => r.id).sort(), ["a", "c"]);
  assert.equal(tally(opts, []).rows.some((r) => r.winner), false);
});

test("Options are one per line, with an optional statement, without repeats", () => {
  assert.deepEqual(parseOptions("Aisha | Library hours\n\nBrian\naisha\n  "), [{ label: "Aisha", detail: "Library hours" }, { label: "Brian", detail: "" }]);
});

test("Attendance rate ignores excused days; school days skip weekends", () => {
  assert.deepEqual(attendanceRate([{ status: "present", n: 7 }, { status: "late", n: 1 }, { status: "absent", n: 2 }, { status: "excused", n: 5 }]), { rate: 80, marked: 10 });
  assert.equal(attendanceRate([]).rate, null);
  assert.equal(pct(1, 3), 33.3);
  assert.equal(pct(1, 0), 0);
  const d = schoolDays("2026-12-14", 3); // a Monday
  assert.deepEqual(d, ["2026-12-10", "2026-12-11", "2026-12-14"]);
});

test("Analytics is for admins and HODs; everyone votes; only admins run polls", () => {
  const m = (role: "institution_admin" | "hod" | "staff" | "student" | "parent") => permsFor([{ role, department: null, attributes: {} }], null);
  assert.ok(m("institution_admin").has("analytics.view") && m("hod").has("analytics.view"));
  assert.ok(!m("staff").has("analytics.view") && !m("student").has("analytics.view"));
  for (const r of ["institution_admin", "hod", "staff", "student", "parent"] as const) assert.ok(m(r).has("polls.vote"), r);
  assert.ok(m("institution_admin").has("polls.manage") && !m("hod").has("polls.manage"));
});

test("Theme cookies fall back safely", () => {
  assert.equal(parseMode("dark"), "dark");
  assert.equal(parseMode("neon"), "system");
  assert.equal(parseMode(undefined), "system");
  assert.equal(parseAccent("maroon"), "maroon");
  assert.equal(parseAccent("<script>"), "green");
});
