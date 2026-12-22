import "server-only";
import { and, count, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { activeYear } from "./queries";
import { progress, setupSteps } from "./setup-rules";

/** The school's setup checklist, read from its own data (C-EDU-070). */
export async function setupProgress(ctx: Ctx) {
  const sid = ctx.school.id;
  const n = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  const year = await activeYear(sid);
  const [years, classes, subjects, staff, teaching, students, feeItems, slots, guardians] = await Promise.all([
    n(db.select({ n: count() }).from(s.academicYears).where(eq(s.academicYears.schoolId, sid))),
    n(db.select({ n: count() }).from(s.streams).where(eq(s.streams.schoolId, sid))),
    n(db.select({ n: count() }).from(s.subjects).where(eq(s.subjects.schoolId, sid))),
    n(db.select({ n: count() }).from(s.memberships).where(and(eq(s.memberships.schoolId, sid), inArray(s.memberships.role, ["staff", "hod"])))),
    n(db.select({ n: count() }).from(s.teachingAssignments).innerJoin(s.streams, eq(s.streams.id, s.teachingAssignments.streamId)).where(eq(s.streams.schoolId, sid))),
    n(db.select({ n: count() }).from(s.students).where(eq(s.students.schoolId, sid))),
    n(db.select({ n: count() }).from(s.feeItems).where(eq(s.feeItems.schoolId, sid))),
    n(db.select({ n: count() }).from(s.timetableSlots).where(eq(s.timetableSlots.schoolId, sid))),
    n(db.select({ n: count() }).from(s.studentGuardians).innerJoin(s.students, eq(s.students.id, s.studentGuardians.studentId)).where(eq(s.students.schoolId, sid))),
  ]);
  const steps = setupSteps({ hasContact: !!(ctx.school.address && ctx.school.phone), years, activeYear: !!year, classes, subjects, staff, teachingAssignments: teaching, students, feeItems, timetableSlots: slots, guardians });
  return { steps, ...progress(steps), hidden: !!ctx.school.settings.onboarding };
}
