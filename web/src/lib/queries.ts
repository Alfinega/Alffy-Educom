import "server-only";
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { UserError } from "./errors";
import { campusLimit, inCampus } from "./campus-rules";
import { OFFERED_STAGES } from "./onboarding-plan";

export async function activeYear(schoolId: string) {
  return db.query.academicYears.findFirst({ where: and(eq(s.academicYears.schoolId, schoolId), eq(s.academicYears.isActive, true)) });
}

export async function termsOf(schoolId: string) {
  return db
    .select({ id: s.terms.id, name: s.terms.name, number: s.terms.number, yearId: s.terms.yearId, year: s.academicYears.name, isActive: s.academicYears.isActive, startsOn: s.terms.startsOn, endsOn: s.terms.endsOn })
    .from(s.terms)
    .innerJoin(s.academicYears, eq(s.academicYears.id, s.terms.yearId))
    .where(eq(s.terms.schoolId, schoolId))
    .orderBy(desc(s.academicYears.startsOn), desc(s.terms.number));
}

/** The latest term of the active year that has started; otherwise its first term. */
export async function currentTerm(schoolId: string) {
  const all = (await termsOf(schoolId)).filter((t) => t.isActive);
  const today = new Date().toISOString().slice(0, 10);
  return all.find((t) => t.startsOn <= today) ?? all[all.length - 1];
}

/** Every class (stream) of a school at the stages EDUCOM serves (secondary for now). campus is the campus name, set only when the school has more than one campus. */
export async function streamsOf(schoolId: string) {
  const [rows, campusList] = await Promise.all([
    db
      .select({ id: s.streams.id, name: s.streams.name, capacity: s.streams.capacity, levelId: s.levels.id, level: s.levels.name, stage: s.levels.stage, sortOrder: s.levels.sortOrder, isFinal: s.levels.isFinal, curriculum: s.levels.curriculum, campusId: s.streams.campusId })
      .from(s.streams)
      .innerJoin(s.levels, eq(s.levels.id, s.streams.levelId))
      .where(and(eq(s.streams.schoolId, schoolId), inArray(s.levels.stage, [...OFFERED_STAGES])))
      .orderBy(asc(s.levels.sortOrder), asc(s.streams.name)),
    campusesOf(schoolId),
  ]);
  const names = new Map(campusList.map((c) => [c.id, c.name]));
  const many = campusList.length > 1;
  return rows.map((r) => ({ ...r, campus: many && r.campusId ? names.get(r.campusId) ?? null : null }));
}

export const streamLabel = (x: { level: string; name: string; campus?: string | null }) => `${x.level} ${x.name}${x.campus ? ` · ${x.campus}` : ""}`;

/** A school's campuses, main campus first. */
export async function campusesOf(schoolId: string) {
  return db.select().from(s.campuses).where(eq(s.campuses.schoolId, schoolId)).orderBy(desc(s.campuses.isMain), asc(s.campuses.name));
}

/** A school's departments, by name. */
export async function departmentsOf(schoolId: string) {
  return db.select().from(s.departments).where(eq(s.departments.schoolId, schoolId)).orderBy(asc(s.departments.name));
}

/** A school's levels at the stages EDUCOM serves (secondary for now), in order. */
export async function levelsOf(schoolId: string) {
  return db.select().from(s.levels).where(and(eq(s.levels.schoolId, schoolId), inArray(s.levels.stage, [...OFFERED_STAGES]))).orderBy(asc(s.levels.sortOrder));
}

/** Context rule: past academic years stay readable but are locked for edits (decision 13). */
export async function assertTermEditable(termId: string, schoolId: string) {
  const row = await db
    .select({ isActive: s.academicYears.isActive })
    .from(s.terms)
    .innerJoin(s.academicYears, eq(s.academicYears.id, s.terms.yearId))
    .where(and(eq(s.terms.id, termId), eq(s.terms.schoolId, schoolId)))
    .then((r) => r[0]);
  if (!row) throw new UserError("Term not found");
  if (!row.isActive) throw new UserError("That academic year is closed. Past years are read-only.");
}

/**
 * Context rule (class enrolment): staff see only the streams they teach. Returns null when the user may see all.
 */
export async function visibleStreamIds(ctx: { memberships: { id: string; role: string; campusId: string | null; schoolId: string }[]; user: { systemRole: string | null } }): Promise<string[] | null> {
  if (ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin") return null;
  if (ctx.memberships.some((m) => m.role === "institution_admin" || m.role === "hod")) {
    // Multi-campus: an admin or HOD tied to one campus sees that campus's classes (and shared ones).
    const limit = campusLimit(ctx.memberships, ctx.user.systemRole);
    if (limit === null) return null;
    const schoolId = ctx.memberships[0].schoolId;
    const rows = await db.select({ id: s.streams.id, campusId: s.streams.campusId }).from(s.streams).where(eq(s.streams.schoolId, schoolId));
    return rows.filter((r) => inCampus(r.campusId, limit)).map((r) => r.id);
  }
  const staff = ctx.memberships.filter((m) => m.role === "staff").map((m) => m.id);
  if (!staff.length) return [];
  const rows = await db.selectDistinct({ id: s.teachingAssignments.streamId }).from(s.teachingAssignments).where(inArray(s.teachingAssignments.membershipId, staff));
  return rows.map((r) => r.id);
}

/** Students actively enrolled in a stream for a year, sorted by surname. */
export async function roster(streamId: string, yearId: string) {
  return db
    .select({ id: s.students.id, firstName: s.students.firstName, lastName: s.students.lastName, studentNo: s.students.studentNo, userId: s.students.userId })
    .from(s.enrolments)
    .innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.streamId, streamId), eq(s.enrolments.yearId, yearId), eq(s.enrolments.status, "active")))
    .orderBy(asc(s.students.lastName), asc(s.students.firstName));
}

/** Primary fee payer contact for each student (decision: reminders and alerts go to the primary payer). */
export async function primaryContacts(studentIds: string[]) {
  if (!studentIds.length) return new Map<string, { name: string; phone: string; email: string | null; language: string | null }>();
  const rows = await db
    .select({ studentId: s.studentGuardians.studentId, name: s.guardians.name, phone: s.guardians.phone, email: s.guardians.email, language: s.users.language })
    .from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .leftJoin(s.users, eq(s.users.id, s.guardians.userId))
    .where(and(inArray(s.studentGuardians.studentId, studentIds), eq(s.studentGuardians.isPrimaryFeePayer, true)));
  return new Map(rows.map((r) => [r.studentId, r]));
}

/** Kampala calendar date today (UTC+3, no daylight saving). */
export const todayUG = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

/** Relational scope: the children linked to a parent's account, or the student themself. */
export async function myStudents(schoolId: string, userId: string) {
  return (await db.selectDistinct({ st: s.students }).from(s.students)
    .leftJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .leftJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, schoolId), or(eq(s.guardians.userId, userId), eq(s.students.userId, userId))))).map((r) => r.st);
}
