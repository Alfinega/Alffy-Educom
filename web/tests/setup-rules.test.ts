import { test } from "node:test";
import assert from "node:assert/strict";
import { areaOf, byArea, progress, setupSteps } from "../src/lib/setup-rules";
import { articlesFor, HELP_ARTICLES, searchHelp } from "../src/lib/help-articles";

const none = { hasContact: false, years: 0, activeYear: false, classes: 0, subjects: 0, staff: 0, teachingAssignments: 0, students: 0, feeItems: 0, timetableSlots: 0, guardians: 0 };

test("a new school has every step open, starting with its contact details", () => {
  const p = progress(setupSteps(none));
  assert.equal(p.done, 0);
  assert.equal(p.total, 10);
  assert.equal(p.next?.key, "profile");
});

test("steps tick themselves from the school's data; a year needs to be the active one", () => {
  const p = progress(setupSteps({ ...none, hasContact: true, years: 1, activeYear: false, classes: 4 }));
  assert.equal(p.done, 2);
  assert.equal(p.next?.key, "year");
  const all = progress(setupSteps({ hasContact: true, years: 1, activeYear: true, classes: 4, subjects: 9, staff: 3, teachingAssignments: 5, students: 40, feeItems: 2, timetableSlots: 30, guardians: 20 }));
  assert.equal(all.done, all.total);
  assert.equal(all.next, null);
});

test("audit actions are grouped into parts of EDUCOM", () => {
  assert.equal(areaOf("grades.publish"), "Marks and grading");
  assert.equal(areaOf("exam.create"), "Exams");
  assert.equal(areaOf("bank.use"), "Exams");
  assert.equal(areaOf("api.exams:write"), "Developer API");
  assert.equal(areaOf("something.else"), "Other");
  assert.deepEqual(byArea([{ action: "exam.create", n: 2 }, { action: "bank.add", n: 3 }, { action: "feed.post", n: 4 }]), [{ area: "Exams", n: 5 }, { area: "Feed", n: 4 }]);
});

test("help guides: families see family guides, staff don't see admin-only ones, search needs every word", () => {
  const fam = articlesFor({ family: true, admin: false });
  assert.ok(fam.every((a) => a.who === "families" || a.who === "everyone"));
  assert.ok(!articlesFor({ family: false, admin: false }).some((a) => a.who === "admin"));
  assert.equal(articlesFor({ family: false, admin: true }).length, HELP_ARTICLES.length);
  assert.ok(searchHelp(HELP_ARTICLES, "report cards").some((a) => a.slug === "report-cards"));
  assert.equal(searchHelp(HELP_ARTICLES, "zebra unicorn").length, 0);
  assert.equal(new Set(HELP_ARTICLES.map((a) => a.slug)).size, HELP_ARTICLES.length);
});
