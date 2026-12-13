import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, csvObjects, safeCell, toCsv } from "../src/lib/csv";
import { parseDate, checkStudents, checkStaff, STUDENT_TEMPLATE, STAFF_TEMPLATE } from "../src/lib/importer";
import { deadline, acceptsSave, overdue, shuffled, autoScore, finalScore, windowOf } from "../src/lib/exams";

test("CSV parser handles quotes, commas, newlines and BOM", () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","he said ""hi"""\n"multi\nline",z\n'), [["a", "b"], ["x, y", 'he said "hi"'], ["multi\nline", "z"]]);
  const { headers, rows } = csvObjects("First Name , Class\nAmina,S1 East\n\n");
  assert.deepEqual(headers, ["first_name", "class"]);
  assert.equal(rows.length, 1);
  assert.equal(safeCell("=HYPERLINK()"), "'=HYPERLINK()");
  assert.equal(toCsv([["a,b", 1]]).trim(), '"a,b",1');
});

test("Dates: ISO or day-first, impossible dates refused", () => {
  assert.equal(parseDate("14/03/2012"), "2012-03-14");
  assert.equal(parseDate("2012-03-14"), "2012-03-14");
  assert.equal(parseDate("31/02/2012"), null);
  assert.equal(parseDate("03/14/2012"), null);
});

test("Student import checks every row before saving", () => {
  const streams = new Map([["s1 east", "stream-1"]]);
  const ok = checkStudents(STUDENT_TEMPLATE, streams);
  assert.equal(ok.errors.length, 0);
  assert.equal(ok.rows[0].streamId, "stream-1");
  assert.equal(ok.rows[0].guardian_phone, "+256772123456");
  const bad = checkStudents(STUDENT_TEMPLATE + "\nJohn,Doe,,X,2012-01-01,S9 West,day,,Mary,,12345,", streams);
  assert.ok(bad.errors.length >= 1);
  assert.equal(bad.errors[0].line, 3);
  assert.match(checkStudents("first_name\nA", streams).errors[0].message, /Missing columns/);
});

test("Staff import validates role and email", () => {
  assert.equal(checkStaff(STAFF_TEMPLATE).errors.length, 0);
  const r = checkStaff("name,email,role\nAnn,not-an-email,staff\nBob,b@x.ug,hod");
  assert.equal(r.errors.length, 2);
});

const exam = { opensAt: new Date("2026-12-01T08:00:00Z"), closesAt: new Date("2026-12-01T10:00:00Z"), durationMin: 60, graceMin: 10 };
const t = (hm: string) => new Date(`2026-12-01T${hm}:00Z`);

test("Exam deadline: own clock, capped at closing, plus extra time", () => {
  assert.deepEqual(deadline(exam, { startedAt: t("08:10"), extraMin: 0 }), t("09:10"));
  assert.deepEqual(deadline(exam, { startedAt: t("09:30"), extraMin: 0 }), t("10:00"));
  assert.deepEqual(deadline(exam, { startedAt: t("09:30"), extraMin: 15 }), t("10:15"));
  assert.equal(windowOf(exam, t("07:59")), "not_open");
  assert.equal(windowOf(exam, t("10:01")), "closed");
});

test("Exam saves: refused after time unless the student was disconnected, within grace", () => {
  const online = { startedAt: t("08:00"), extraMin: 0, lastSeenAt: t("08:59"), submittedAt: null };
  assert.equal(acceptsSave(exam, online, t("08:59")), true);
  assert.equal(acceptsSave(exam, online, t("09:05")), false);
  assert.equal(overdue(exam, online, t("09:05")), true);
  const dropped = { ...online, lastSeenAt: t("08:40") };
  assert.equal(acceptsSave(exam, dropped, t("09:08")), true);
  assert.equal(acceptsSave(exam, dropped, t("09:11")), false);
  assert.equal(acceptsSave(exam, { ...online, submittedAt: t("08:30") }, t("08:31")), false);
});

test("Exam scoring and stable shuffle", () => {
  const qs = [{ id: "a", kind: "mcq", answer: "1", marks: 2 }, { id: "b", kind: "mcq", answer: "0", marks: 1 }, { id: "c", kind: "short", answer: null, marks: 5 }];
  assert.equal(autoScore(qs, { a: "1", b: "2", c: "x" }), 2);
  assert.equal(finalScore(qs, { a: "1" }, {}), null);
  assert.equal(finalScore(qs, { a: "1" }, { c: 9 }), 7);
  const items = ["q1", "q2", "q3", "q4", "q5"].map((id) => ({ id }));
  assert.deepEqual(shuffled(items, "student-1"), shuffled(items, "student-1"));
  assert.equal(shuffled(items, "student-1").length, 5);
});
