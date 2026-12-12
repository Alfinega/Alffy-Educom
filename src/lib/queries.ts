import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { UserError } from "./errors";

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

export async function streamsOf(schoolId: string) {
  return db
    .select({ id: s.streams.id, name: s.streams.name, capacity: s.streams.capacity, levelId: s.levels.id, level: s.levels.name, stage: s.levels.stage, sortOrder: s.levels.sortOrder, isFinal: s.levels.isFinal })
    .from(s.streams)
    .innerJoin(s.levels, eq(s.levels.id, s.streams.levelId))
    .where(eq(s.streams.schoolId, schoolId))
    .orderBy(asc(s.levels.sortOrder), asc(s.streams.name));
}

export const streamLabel = (x: { level: string; name: string }) => `${x.level} ${x.name}`;

export async function levelsOf(schoolId: string) {
  return db.select().from(s.levels).where(eq(s.levels.schoolId, schoolId)).orderBy(asc(s.levels.sortOrder));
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
export async function visibleStreamIds(ctx: { memberships: { id: string; role: string }[]; user: { systemRole: string | null } }): Promise<string[] | null> {
  if (ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin") return null;
  if (ctx.memberships.some((m) => m.role === "institution_admin" || m.role === "hod")) return null;
  const staff = ctx.memberships.filter((m) => m.role === "staff").map((m) => m.id);
  if (!staff.length) return [];
  const rows = await db.selectDistinct({ id: s.teachingAssignments.streamId }).from(s.teachingAssignments).where(inArray(s.teachingAssignments.membershipId, staff));
  return rows.map((r) => r.id);
}
