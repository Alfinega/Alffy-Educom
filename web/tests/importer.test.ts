import { test } from "node:test";
import assert from "node:assert/strict";
import { APPLICATION_TEMPLATE, checkApplications, checkStudents, STUDENT_COLUMNS, STUDENT_TEMPLATE } from "../src/lib/importer";
import { parseCsv } from "../src/lib/csv";

const streams = new Map([["s1 east", "stream-1"]]);

test("the full student template has every column and its example row passes", () => {
  const [head, row] = parseCsv(STUDENT_TEMPLATE);
  assert.equal(head.length, STUDENT_COLUMNS.length);
  assert.equal(row.length, STUDENT_COLUMNS.length);
  assert.ok(STUDENT_COLUMNS.length >= 38);
  const r = checkStudents(STUDENT_TEMPLATE, streams);
  assert.deepEqual(r.errors, []);
  assert.equal(r.rows[0].allergies, "Peanuts");
  assert.equal(r.rows[0].consent_media, false);
  assert.equal(r.rows[0].transport, "none");
});

test("old 12-column files still import", () => {
  const csv = "first_name,last_name,gender,date_of_birth,class,guardian_name,guardian_phone\nAmina,Nakato,F,14/03/2012,S1 East,Sarah Nakato,0772123456";
  const r = checkStudents(csv, streams);
  assert.deepEqual(r.errors, []);
  assert.equal(r.rows[0].fee_plan, "standard");
  assert.equal(r.rows[0].scholarship_pct, 0);
});

test("extra columns are checked", () => {
  const base = "first_name,last_name,gender,date_of_birth,class,guardian_name,guardian_phone";
  const one = (cols: string, vals: string) => checkStudents(`${base},${cols}\nAmina,Nakato,F,14/03/2012,S1 East,Sarah Nakato,0772123456,${vals}`, streams).errors[0]?.message;
  assert.match(one("consent_media", "maybe") ?? "", /consent_media must be yes or no/);
  assert.match(one("transport", "boat") ?? "", /transport must be one of/);
  assert.match(one("scholarship_pct", "150") ?? "", /scholarship_pct must be 0 to 100/);
  assert.match(one("guardian2_phone", "12345") ?? "", /guardian2_phone must be a Ugandan mobile number/);
  assert.match(one("admitted_on", "31/02/2027") ?? "", /admitted_on must be/);
  assert.equal(one("consent_media,transport,guardian2_phone", "yes,school bus,0701234567"), undefined);
});

test("applications: template passes, class level and duplicates are checked", () => {
  const levels = new Map([["s1", "level-1"]]);
  const r = checkApplications(APPLICATION_TEMPLATE, levels);
  assert.deepEqual(r.errors, []);
  assert.equal(r.rows[0].levelId, "level-1");
  assert.equal(r.rows[0].photo, false);
  const bad = checkApplications(`${APPLICATION_TEMPLATE.split("\n")[0]}\nA,B,M,02/05/2014,,S9,,,G,,0772123456,,,,,`, levels);
  assert.match(bad.errors[0].message, /class_applied “S9”/);
  const twice = checkApplications(`${APPLICATION_TEMPLATE}\n${APPLICATION_TEMPLATE.split("\n")[1]}`, levels);
  assert.match(twice.errors[0].message, /twice/);
  assert.match(checkApplications("first_name\nA", levels).errors[0].message, /Missing columns/);
});
