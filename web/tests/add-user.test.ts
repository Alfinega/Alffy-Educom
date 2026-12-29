import { test } from "node:test";
import assert from "node:assert/strict";
import { addableRoles, isHodOnly, ownerEmails, staffAddProblem, studentAddProblem, systemAddProblem, type Adder } from "../src/lib/add-user-rules";
import { addStaffAccountSchema, addSystemAccountSchema, quickStudentSchema, enrolmentSchema, quickStudentToEnrolment, studentLoginSchema } from "../../brain/src/schemas";

const sys = (r: Adder["systemRole"]): Adder => ({ systemRole: r, memberships: [] });
const member = (role: Adder["memberships"][number]["role"], department: string | null = null, campusId: string | null = null): Adder => ({ systemRole: null, memberships: [{ role, department, campusId }] });

const owner: Adder = { systemRole: "system_master", memberships: [], isOwner: true };

test("each role adds only roles below its own level; only the owner's Master account adds Masters", () => {
  assert.deepEqual(addableRoles(owner), ["system_master", "system_admin", "system_operator", "institution_admin", "hod", "staff", "student"]);
  assert.deepEqual(addableRoles(sys("system_master")), ["system_admin", "system_operator", "institution_admin", "hod", "staff", "student"], "another Master adds every role but Master");
  assert.deepEqual(addableRoles({ systemRole: "system_admin", memberships: [], isOwner: true }), ["system_operator", "institution_admin", "hod", "staff", "student"], "the owner flag means nothing below Master");
  assert.deepEqual(addableRoles(sys("system_admin")), ["system_operator", "institution_admin", "hod", "staff", "student"]);
  assert.deepEqual(addableRoles(sys("system_operator")), ["hod", "staff", "student"], "an operator adds no platform role and no Institution Admin");
  assert.deepEqual(addableRoles(member("institution_admin")), ["hod", "staff", "student"]);
  assert.deepEqual(addableRoles(member("hod", "Sciences")), ["staff", "student"]);
});

test("staff, parents and students can't add accounts", () => {
  assert.deepEqual(addableRoles(member("staff", "Languages")), []);
  assert.deepEqual(addableRoles(member("parent")), []);
  assert.deepEqual(addableRoles(member("student")), []);
  assert.deepEqual(addableRoles(sys(null)), []);
});

test("the highest role counts: a staff member who is also HOD elsewhere in the school can add", () => {
  const a: Adder = { systemRole: null, memberships: [{ role: "staff", department: "Languages", campusId: null }, { role: "hod", department: "Sciences", campusId: null }] };
  assert.deepEqual(addableRoles(a), ["staff", "student"]);
  assert.ok(isHodOnly(a));
  assert.ok(!isHodOnly(member("institution_admin")));
  assert.ok(!isHodOnly({ systemRole: "system_admin", memberships: [{ role: "hod", department: "Sciences", campusId: null }] }));
});

test("an HOD adds staff only to their own department, with no finance access", () => {
  const hod = member("hod", "Sciences");
  assert.deepEqual(staffAddProblem(hod, { role: "staff", department: "Sciences", campusId: null, finance: false }, null), { campusId: null });
  assert.match((staffAddProblem(hod, { role: "staff", department: "Languages", campusId: null, finance: false }, null) as { error: string }).error, /own department \(Sciences\)/);
  assert.match((staffAddProblem(hod, { role: "staff", department: null, campusId: null, finance: false }, null) as { error: string }).error, /own department/);
  assert.match((staffAddProblem(hod, { role: "hod", department: "Sciences", campusId: null, finance: false }, null) as { error: string }).error, /below your own level/);
  assert.match((staffAddProblem(hod, { role: "staff", department: "Sciences", campusId: null, finance: true }, null) as { error: string }).error, /finance/);
});

test("an Institution Admin adds HODs and staff but not another Institution Admin; an HOD needs a department", () => {
  const admin = member("institution_admin");
  assert.deepEqual(staffAddProblem(admin, { role: "hod", department: "Sciences", campusId: null, finance: false }, null), { campusId: null });
  assert.deepEqual(staffAddProblem(admin, { role: "staff", department: "Finance", campusId: null, finance: true }, null), { campusId: null });
  assert.equal((staffAddProblem(admin, { role: "institution_admin", department: null, campusId: null, finance: false }, null) as { error: string }).error, "Only a System Admin or System Master can add an Institution Admin.");
  assert.match((staffAddProblem(admin, { role: "hod", department: null, campusId: null, finance: false }, null) as { error: string }).error, /needs a department/);
  assert.deepEqual(staffAddProblem(sys("system_admin"), { role: "institution_admin", department: null, campusId: null, finance: false }, null), { campusId: null });
  assert.deepEqual(staffAddProblem(sys("system_master"), { role: "institution_admin", department: null, campusId: null, finance: false }, null), { campusId: null });
  assert.equal((staffAddProblem(sys("system_operator"), { role: "institution_admin", department: null, campusId: null, finance: false }, null) as { error: string }).error, "Only a System Admin or System Master can add an Institution Admin.");
  assert.deepEqual(staffAddProblem(sys("system_operator"), { role: "hod", department: "Sciences", campusId: null, finance: false }, null), { campusId: null });
});

test("campus-limited adders keep new staff on their own campus", () => {
  const admin = member("institution_admin", null, "a");
  assert.deepEqual(staffAddProblem(admin, { role: "staff", department: null, campusId: null, finance: false }, ["a"]), { campusId: "a" }, "blank goes to their only campus");
  assert.deepEqual(staffAddProblem(admin, { role: "staff", department: null, campusId: "b", finance: false }, ["a"]), { error: "You can only add records for your own campus." });
  assert.deepEqual(staffAddProblem(member("institution_admin"), { role: "staff", department: null, campusId: "b", finance: false }, null), { campusId: "b" });
});

test("students: HOD and above, only in classes within reach", () => {
  assert.equal(studentAddProblem(member("hod", "Sciences"), true), null);
  assert.equal(studentAddProblem(member("institution_admin"), true), null);
  assert.equal(studentAddProblem(sys("system_operator"), true), null);
  assert.match(studentAddProblem(member("hod", "Sciences"), false)!, /own campus/);
  assert.match(studentAddProblem(member("staff"), true)!, /can't add students/);
});

test("platform accounts: only Masters and Admins, below their level, never over an existing platform role", () => {
  assert.equal(systemAddProblem(sys("system_master"), "system_admin", null), null);
  assert.equal(systemAddProblem(owner, "system_master", null), null);
  assert.equal(systemAddProblem(sys("system_master"), "system_master", null), "Only the platform owner's account can add a System Master.");
  assert.equal(systemAddProblem(sys("system_admin"), "system_operator", { systemRole: null }), null, "an existing account with no platform role can be raised");
  assert.match(systemAddProblem(sys("system_admin"), "system_admin", null)!, /below your own level/);
  assert.match(systemAddProblem(sys("system_admin"), "system_master", null)!, /below your own level/);
  assert.match(systemAddProblem(sys("system_operator"), "system_operator", null)!, /below your own level/);
  assert.match(systemAddProblem(member("institution_admin"), "system_operator", null)!, /below your own level/);
  assert.match(systemAddProblem(sys("system_master"), "system_operator", { systemRole: "system_admin" })!, /already has/);
  assert.match(systemAddProblem(sys("system_master"), "staff", null)!, /platform role/);
});

test("Zod: staff form reads email in lower case, phone as +256, blank campus as every campus", () => {
  const v = addStaffAccountSchema.parse({ name: " Ann Akello ", email: "Ann@Example.ORG", phone: "0772 123456", role: "staff", department: "Sciences", campusId: "", finance: "on" });
  assert.equal(v.email, "ann@example.org");
  assert.equal(v.phone, "+256772123456");
  assert.equal(v.campusId, null);
  assert.equal(v.finance, true);
  assert.equal(v.name, "Ann Akello");
  assert.equal(addStaffAccountSchema.parse({ name: "A", email: "a@b.co", role: "hod", phone: "" }).phone, undefined);
  assert.equal(addStaffAccountSchema.safeParse({ name: "A", email: "nope", role: "staff" }).success, false);
  assert.equal(addStaffAccountSchema.safeParse({ name: "A", email: "a@b.co", role: "parent" }).success, false, "parents are not added here");
});

test("Zod: platform form needs an operator's job", () => {
  const bad = addSystemAccountSchema.safeParse({ name: "Op", email: "op@educom.test", role: "system_operator", systemFunction: "" });
  assert.equal(bad.success, false);
  assert.equal(bad.error!.issues[0].path[0], "systemFunction");
  assert.equal(addSystemAccountSchema.parse({ name: "Op", email: "op@educom.test", role: "system_operator", systemFunction: "support" }).systemFunction, "support");
  assert.equal(addSystemAccountSchema.parse({ name: "Ad", email: "ad@educom.test", role: "system_admin", systemFunction: "" }).systemFunction, null);
});

test("Zod: quick student form keeps what the parent answered, never assumes a yes, and becomes a full enrolment", () => {
  const form = { firstName: "Irene", lastName: "Nansubuga", gender: "female", dateOfBirth: "2012-03-04", nationality: "Ugandan", streamId: "00000000-0000-4000-8000-000000000001",
    studentType: "day", admittedOn: "2026-12-21", guardianName: "Rose Nakato", guardianRelationship: "Mother", guardianPhone: "0772 000001", guardianEmail: "",
    consentEnrolment: "yes", consentDataPrivacy: "yes", consentMedia: "no", consentBy: "Rose Nakato", email: "" };
  const v = quickStudentSchema.parse(form);
  assert.equal(v.email, null);
  const e = quickStudentToEnrolment(v);
  assert.equal(e.guardians.length, 1);
  assert.equal(e.guardians[0].isPrimaryFeePayer, true);
  assert.equal(e.guardians[0].phone, "+256772000001");
  assert.equal(e.consent.media, false);
  assert.equal(e.consent.crossBorderStorage, null);
  assert.equal(e.consent.chatClasses, null);
  assert.equal(e.logistics.feePlan, "standard");
  const noPrivacy = quickStudentSchema.safeParse({ ...form, consentDataPrivacy: "no" });
  assert.equal(noPrivacy.success && enrolmentSchema.safeParse(quickStudentToEnrolment(noPrivacy.data)).success, false, "a parent's no to records stops the enrolment");
  const blank = quickStudentSchema.parse({ ...form, consentEnrolment: "", consentDataPrivacy: undefined, consentMedia: "", consentBy: "" });
  assert.deepEqual(enrolmentSchema.parse(quickStudentToEnrolment(blank)).consent, { enrolment: null, dataPrivacy: null, media: null, crossBorderStorage: null, healthDetails: null, chatClasses: null, givenBy: "" });
  assert.equal(quickStudentSchema.parse({ ...form, email: "Irene@School.UG" }).email, "irene@school.ug");
  assert.equal(studentLoginSchema.safeParse({ studentId: "x", email: "a@b.co" }).success, false);
});

test("owner emails come from a comma-separated setting; blank means nobody", () => {
  assert.deepEqual(ownerEmails(undefined), []);
  assert.deepEqual(ownerEmails(" "), []);
  assert.deepEqual(ownerEmails(" Owner@Example.org , second@x.co,"), ["owner@example.org", "second@x.co"]);
});
