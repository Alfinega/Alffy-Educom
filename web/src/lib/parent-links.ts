import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";

/** The children linked to this parent or guardian account at this school, with the guardian record that links them. */
export async function myChildren(schoolId: string, userId: string) {
  return db.select({ st: s.students, g: s.guardians }).from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .innerJoin(s.students, eq(s.students.id, s.studentGuardians.studentId))
    .where(and(eq(s.students.schoolId, schoolId), eq(s.guardians.userId, userId)));
}

/** Parent and guardian accounts of the given learners, for notices. */
export async function parentUsersOf(studentIds: string[]) {
  if (!studentIds.length) return [];
  const rows = await db.selectDistinct({ u: s.guardians.userId }).from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId)).where(inArray(s.studentGuardians.studentId, studentIds));
  return rows.map((r) => r.u).filter((x): x is string => !!x);
}
