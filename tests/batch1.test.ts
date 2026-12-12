import { test } from "node:test";
import assert from "node:assert/strict";
import { clashes, periodTime, schoolDay } from "../src/lib/timetable";
import { attendancePct, tally } from "../src/lib/attendance";

test("timetable clash detection covers class, teacher and room", () => {
  const ex = [{ id: "1", streamId: "s1", teacherId: "t1", room: "Lab 1", day: 1, period: 2 }];
  assert.deepEqual(clashes(ex, { streamId: "s2", teacherId: "t2", room: "Lab 2", day: 1, period: 2 }), []);
  assert.equal(clashes(ex, { streamId: "s1", teacherId: "t2", room: null, day: 1, period: 2 }).length, 1);
  assert.match(clashes(ex, { streamId: "s2", teacherId: "t1", room: null, day: 1, period: 2 })[0], /teacher/);
  assert.match(clashes(ex, { streamId: "s2", teacherId: null, room: " lab 1 ", day: 1, period: 2 })[0], /room/);
  assert.deepEqual(clashes(ex, { id: "1", streamId: "s1", teacherId: "t1", room: "Lab 1", day: 1, period: 2 }), [], "editing itself is not a clash");
  assert.deepEqual(clashes(ex, { streamId: "s1", teacherId: "t1", room: "Lab 1", day: 2, period: 2 }), []);
});

test("period times and school days", () => {
  assert.equal(periodTime(1), "08:00");
  assert.equal(periodTime(3), "09:20");
  assert.equal(schoolDay("2026-12-07"), 1); // Monday
  assert.equal(schoolDay("2026-12-12"), 0); // Saturday
});

test("attendance percentage counts late as attended and ignores excused", () => {
  assert.equal(attendancePct(["present", "late", "absent", "excused"]), 66.7);
  assert.equal(attendancePct([]), null);
  assert.deepEqual(tally(["present", "absent", "absent"]), { present: 1, late: 0, absent: 2, excused: 0 });
});

import { autoSchedule } from "../src/lib/timetable";
test("auto-scheduler never double-books a teacher and reports what it could not place", () => {
  const others = [{ streamId: "other", teacherId: "t1", room: null, day: 1, period: 1 }];
  const { placed, unplaced } = autoSchedule(others, "s1", [
    { subjectId: "math", teacherId: "t1", perWeek: 6 },
    { subjectId: "eng", teacherId: "t2", perWeek: 5 },
  ], 8);
  assert.equal(placed.length, 11);
  assert.deepEqual(unplaced, []);
  assert.ok(!placed.some((p) => p.teacherId === "t1" && p.day === 1 && p.period === 1));
  const keys = placed.map((p) => `${p.day}-${p.period}`);
  assert.equal(new Set(keys).size, keys.length, "no two lessons in one slot");
  const tooMany = autoSchedule([], "s1", [{ subjectId: "x", teacherId: null, perWeek: 50 }], 8);
  assert.equal(tooMany.unplaced[0].missing, 10);
});
