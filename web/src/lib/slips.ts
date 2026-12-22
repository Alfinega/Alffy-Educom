import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";

type Slip = typeof s.permissionSlips.$inferSelect;

/** The learners a slip is for: its class, or every learner enrolled in the school that year (C-EDU-038). */
export async function slipLearners(slip: Pick<Slip, "schoolId" | "streamId" | "yearId">) {
  const where = [eq(s.enrolments.schoolId, slip.schoolId), eq(s.enrolments.yearId, slip.yearId), eq(s.enrolments.status, "active")];
  if (slip.streamId) where.push(eq(s.enrolments.streamId, slip.streamId));
  return db.select({ id: s.students.id, firstName: s.students.firstName, lastName: s.students.lastName, studentNo: s.students.studentNo, streamId: s.enrolments.streamId })
    .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(...where)).orderBy(asc(s.students.lastName), asc(s.students.firstName));
}
