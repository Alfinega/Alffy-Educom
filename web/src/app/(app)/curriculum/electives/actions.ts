"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { electiveCheck, electiveLevels, isExamYear } from "@/lib/curriculum";
import { UserError } from "@/lib/errors";
import { activeYear } from "@/lib/queries";
import { electivesFormSchema } from "@/lib/validation";
import type { FormState } from "@/components/action-form";

/**
 * Records the 1 or 2 electives an S3 or S4 learner takes. The choice is fixed from S3: once a learner is in the
 * exam year (S4), changing it needs an admin and a reason, and both are kept in the audit log.
 */
export async function saveElectives(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("students.manage");
    if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
    const v = electivesFormSchema.parse(Object.fromEntries(fd));
    const year = await activeYear(ctx.school.id);
    if (!year) throw new UserError("Set the current academic year first.");
    const [row] = await db.select({ studentId: s.students.id, first: s.students.firstName, last: s.students.lastName, levelId: s.streams.levelId, campusId: s.streams.campusId })
      .from(s.enrolments)
      .innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
      .innerJoin(s.streams, eq(s.streams.id, s.enrolments.streamId))
      .where(and(eq(s.enrolments.studentId, v.studentId), eq(s.enrolments.yearId, year.id), eq(s.enrolments.schoolId, ctx.school.id), eq(s.enrolments.status, "active")));
    if (!row) throw new UserError("This learner isn't in a class this year.");
    if (!inCampus(row.campusId, campusLimit(ctx.memberships, ctx.user.systemRole))) throw new Forbidden();
    const oLevels = await db.select({ id: s.levels.id, sortOrder: s.levels.sortOrder }).from(s.levels).where(and(eq(s.levels.schoolId, ctx.school.id), eq(s.levels.stage, "lower_secondary")));
    if (!electiveLevels(oLevels).some((l) => l.id === row.levelId)) throw new UserError("Electives are chosen in S3 and S4 only.");

    const subjects = await db.select({ id: s.subjects.id, name: s.subjects.name, lscCompulsoryUpper: s.subjects.lscCompulsoryUpper, lscElectiveGroup: s.subjects.lscElectiveGroup })
      .from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id));
    const byId = new Map(subjects.map((x) => [x.id, x]));
    if (v.subjectIds.some((id) => !byId.has(id))) throw new UserError("Subject not found.");
    const chosen = v.subjectIds.map((id) => byId.get(id)!);
    const check = electiveCheck(chosen, subjects.filter((x) => x.lscCompulsoryUpper).length);
    if (check.error) throw new UserError(check.error);

    const before = (await db.select({ subjectId: s.studentElectives.subjectId }).from(s.studentElectives).where(eq(s.studentElectives.studentId, v.studentId))).map((x) => x.subjectId);
    const same = before.length === chosen.length && chosen.every((c) => before.includes(c.id));
    if (same) return "No change.";
    const examYear = isExamYear(row.levelId, oLevels);
    if (examYear && before.length) {
      if (!ctx.perms.has("settings.manage")) throw new Forbidden("Electives are fixed in S4. Only an admin can change them.");
      if (!v.reason) throw new UserError("Give a reason for changing an S4 learner's electives.");
    }
    await db.transaction(async (tx) => {
      await tx.delete(s.studentElectives).where(eq(s.studentElectives.studentId, v.studentId));
      if (chosen.length) await tx.insert(s.studentElectives).values(chosen.map((c) => ({ schoolId: ctx.school.id, studentId: v.studentId, subjectId: c.id, chosenBy: ctx.user.id })));
      await audit(ctx, "student.electives", "student", v.studentId, {
        before: before.map((id) => byId.get(id)?.name ?? id), after: chosen.map((c) => c.name), reason: v.reason, examYear,
      }, tx);
    });
    revalidatePath("/curriculum/electives");
    const who = `${row.first} ${row.last}`;
    const msg = chosen.length ? `Saved ${who}: ${chosen.map((c) => c.name).join(" and ")}.` : `Cleared ${who}'s electives.`;
    return check.warning ? `${msg} ${check.warning}` : msg;
  });
}
