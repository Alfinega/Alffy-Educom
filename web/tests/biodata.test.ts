import { test } from "node:test";
import assert from "node:assert/strict";
import { applyBio, BIO_FIELDS, canSee, cleanValue, completeness, type Store } from "../src/lib/biodata-fields";
import { isPlaceholderEmail, looksLikeEmail, placeholderEmail, signInName, studentUsername } from "../src/lib/student-login-rules";
import { checkStudents, STUDENT_COLUMNS } from "../src/lib/importer";

const empty = (): Record<Store, Record<string, string>> => ({ profile: {}, private: {}, health: {}, history: {} });
const full = { private: true, health: true }, teacher = { private: false, health: false }, nurse = { private: false, health: true };
const f = (key: string) => BIO_FIELDS.find((x) => x.key === key)!;

test("field keys are unique and every store is used", () => {
  const keys = BIO_FIELDS.map((x) => x.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const st of ["profile", "private", "health", "history"]) assert.ok(BIO_FIELDS.some((x) => x.store === st), st);
});

test("who sees what: private for the head and admins, health also for the sick bay, the rest for teachers", () => {
  assert.ok(canSee("profile", teacher) && canSee("history", teacher));
  assert.ok(!canSee("private", teacher) && !canSee("health", teacher));
  assert.ok(canSee("health", nurse) && !canSee("private", nurse));
  assert.ok(canSee("private", full) && canSee("health", { private: true, health: false }));
});

test("values are checked like the form: lists, numbers, years, PLE aggregate range, length", () => {
  assert.equal(cleanValue(f("religion"), " Muslim "), "Muslim");
  assert.ok(typeof cleanValue(f("religion"), "Jedi") !== "string");
  assert.equal(cleanValue(f("pleAggregate"), "8"), "8");
  assert.ok(typeof cleanValue(f("pleAggregate"), "40") !== "string");
  assert.ok(typeof cleanValue(f("pleAggregate"), "eight") !== "string");
  assert.equal(cleanValue(f("pleYear"), "2022", 2026), "2022");
  assert.ok(typeof cleanValue(f("pleYear"), "2030", 2026) !== "string");
  assert.ok(typeof cleanValue(f("clubs"), "x".repeat(201)) !== "string");
  assert.equal(cleanValue(f("homeAddress"), "x".repeat(900)), "x".repeat(900)); // long field
  assert.equal(cleanValue(f("clubs"), "   "), "");
});

test("saving changes only what the editor may see, and reports which fields changed", () => {
  const cur = empty();
  cur.private.religion = "Anglican"; cur.health.allergies = "Peanuts"; cur.profile.clubs = "Debate";
  const r = applyBio(cur, { clubs: "Debate, Chess", religion: "Muslim", allergies: "", district: "Wakiso" }, teacher);
  assert.deepEqual(r.changed.sort(), ["clubs", "district"]);
  assert.equal(r.next.private.religion, "Anglican"); // a teacher can't change it
  assert.equal(r.next.health.allergies, "Peanuts");
  const r2 = applyBio(cur, { religion: "Muslim", allergies: "" }, full);
  assert.deepEqual(r2.changed.sort(), ["allergies", "religion"]);
  assert.equal(r2.next.private.religion, "Muslim");
  assert.ok(!("allergies" in r2.next.health)); // cleared
  assert.deepEqual(cur.private.religion, "Anglican"); // input not mutated
});

test("an old value that doesn't fit today's list can be left as it is", () => {
  const cur = empty(); cur.health.bloodGroup = "o positive";
  const r = applyBio(cur, { bloodGroup: "o positive" }, full);
  assert.deepEqual(r.errors, []); assert.deepEqual(r.changed, []);
  assert.ok(applyBio(cur, { bloodGroup: "purple" }, full).errors.length);
});

test("completeness counts only fields the person can see", () => {
  const cur = empty(); cur.profile.clubs = "Debate"; cur.private.religion = "Muslim";
  const t = completeness(cur, teacher), a = completeness(cur, full);
  assert.equal(t.filled, 1); assert.equal(a.filled, 2);
  assert.ok(a.total > t.total);
});

test("student usernames: school code and admission number, letters digits _ and . only", () => {
  assert.equal(studentUsername("MSS", "ADM/2026/0012"), "mss.adm_2026_0012");
  assert.equal(studentUsername("Light HS", " 1234 "), "light_hs.1234");
  assert.match(studentUsername("É-Cole", "Ñ/9"), /^[a-z0-9_.]+$/);
  assert.equal(studentUsername("", ""), "school.student");
});

test("placeholder emails can't receive mail and show as the username", () => {
  const e = placeholderEmail("mss.adm_1");
  assert.ok(e.endsWith(".invalid") && isPlaceholderEmail(e) && !isPlaceholderEmail("a@b.com"));
  assert.equal(signInName({ email: e, username: "mss.adm_1" }), "mss.adm_1");
  assert.equal(signInName({ email: "a@b.com", username: null }), "a@b.com");
  assert.ok(looksLikeEmail("a@b.com") && !looksLikeEmail("mss.adm_1"));
});

test("Excel import: own admission numbers, join date and biodata columns, checked per row", () => {
  const streams = new Map([["s1 east", "stream-1"]]);
  const cols = ["first_name", "last_name", "gender", "date_of_birth", "class", "guardian_name", "guardian_phone", "admission_no", "joined_on", "entry_class", "religion", "ple_aggregate", "clubs", "allergies", "emergency_1_phone"];
  for (const c of cols) assert.ok(STUDENT_COLUMNS.includes(c), c);
  const row = (o: Record<string, string>) => cols.map((c) => o[c] ?? "").join(",");
  const base = { first_name: "Amina", last_name: "Nakato", gender: "F", date_of_birth: "14/03/2012", class: "S1 East", guardian_name: "Sarah", guardian_phone: "0772123456" };
  const csv = [cols.join(","),
    row({ ...base, admission_no: "OLD/123", joined_on: "05/02/2024", entry_class: "S1", religion: "Muslim", ple_aggregate: "8", clubs: "Debate", allergies: "Peanuts", emergency_1_phone: "0700000001" }),
    row({ ...base, first_name: "Bob", admission_no: "OLD/123" }),
    row({ ...base, first_name: "Cleo", religion: "Jedi" }),
    row({ ...base, first_name: "Dan", ple_aggregate: "50" }),
  ].join("\n");
  const r = checkStudents(csv, streams);
  assert.equal(r.rows.length, 1);
  const a = r.rows[0];
  assert.equal(a.admission_no, "OLD/123"); assert.equal(a.joined_on, "2024-02-05"); assert.equal(a.entry_class, "S1");
  assert.equal(a.bio.private.religion, "Muslim"); assert.equal(a.bio.history.pleAggregate, "8"); assert.equal(a.bio.profile.clubs, "Debate");
  assert.equal(a.bio.health.allergies, "Peanuts"); assert.equal(a.bio.private.emergency1Phone, "0700000001");
  assert.deepEqual(r.errors.map((e) => e.line), [3, 4, 5]);
  assert.match(r.errors[0].message, /appears twice/);
  assert.match(r.errors[1].message, /religion/);
  assert.match(r.errors[2].message, /ple_aggregate/);
});

test("private biodata is for school admins; the sick bay gets medical records only; teachers and HODs neither", async () => {
  const { permsFor } = await import("../src/lib/rbac");
  const m = (role: "institution_admin" | "hod" | "staff", department: string | null = null) => [{ role, department, attributes: {} }];
  const admin = permsFor(m("institution_admin"), null), hod = permsFor(m("hod", "Sciences"), null), teacher = permsFor(m("staff", "Sciences"), null), nurse = permsFor(m("staff", "Health"), null);
  assert.ok(admin.has("students.private") && admin.has("students.health"));
  assert.ok(!hod.has("students.private") && !hod.has("students.health"));
  assert.ok(!teacher.has("students.private") && !teacher.has("students.health"));
  assert.ok(nurse.has("students.health") && !nurse.has("students.private"));
});
