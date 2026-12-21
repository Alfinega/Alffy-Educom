"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { streamsOf } from "@/lib/queries";
import { gradableScope } from "@/lib/scope";
import { examYearStreams, unebClass } from "@/lib/uneb";
import { unebResultsFormSchema } from "@/lib/validation";
import type { FormState } from "@/components/action-form";

/**
 * Save UNEB's UCE results for an S4 class, as typed from UNEB's release (C-EDU-024). School-wide approvers only
 * (Institution Admin and system staff), because these are the learner's official results. A row left blank removes
 * that learner's record. Grades only count for subjects the learner sits.
 */
export async function saveUnebResults(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.publish");
    if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
    if ((await gradableScope(ctx)) !== null) throw new Forbidden("Only a school admin can record UNEB results.");
    const v = unebResultsFormSchema.parse(Object.fromEntries(fd));
    const year = await db.query.academicYears.findFirst({ where: and(eq(s.academicYears.id, v.yearId), eq(s.academicYears.schoolId, ctx.school.id)) });
    if (!year) throw new UserError("Year not found.");
    const stream = (await examYearStreams(ctx.school.id, await streamsOf(ctx.school.id))).find((x) => x.id === v.streamId);
    if (!stream) throw new UserError("Choose an S4 class on the Lower Secondary Curriculum.");
    const { candidates, columns, existing } = await unebClass(ctx.school.id, stream.id, year.id);
    const byId = new Map(candidates.map((c) => [c.id, c]));
    const subject = new Map(columns.map((c) => [c.id, c]));

    let saved = 0, removed = 0;
    await db.transaction(async (tx) => {
      for (const row of v.rows) {
        const c = byId.get(row.studentId);
        if (!c) continue;
        const grades = row.grades.filter((g) => c.takes.has(g.subjectId) && subject.has(g.subjectId))
          .map((g) => ({ subjectId: g.subjectId, code: subject.get(g.subjectId)!.code, name: subject.get(g.subjectId)!.name, grade: g.grade }));
        const empty = !grades.length && !row.projectGrade && row.result == null;
        if (empty) {
          if (existing.has(c.id)) { await tx.delete(s.unebResults).where(and(eq(s.unebResults.studentId, c.id), eq(s.unebResults.yearId, year.id))); removed++; }
          continue;
        }
        await tx.insert(s.unebResults).values({ schoolId: ctx.school.id, studentId: c.id, yearId: year.id, indexNo: c.indexNo, result: row.result, projectGrade: row.projectGrade, grades, enteredBy: ctx.user.id })
          .onConflictDoUpdate({ target: [s.unebResults.studentId, s.unebResults.yearId], set: { indexNo: c.indexNo, result: row.result, projectGrade: row.projectGrade, grades, enteredBy: ctx.user.id, updatedAt: new Date() } });
        saved++;
      }
      await audit(ctx, "uneb_results.save", "stream", stream.id, { year: year.name, saved, removed }, tx);
    });
    revalidatePath("/gradebook/uneb");
    return `Saved UNEB results for ${saved} learner${saved === 1 ? "" : "s"}${removed ? `, removed ${removed}` : ""}.`;
  });
}
