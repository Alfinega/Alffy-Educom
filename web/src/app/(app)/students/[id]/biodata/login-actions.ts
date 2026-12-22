"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { refuseInSupportSession, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { idParam } from "@/lib/ids";
import { visibleStreamIds } from "@/lib/queries";
import { backfillStudentLogins, resetStartingPassword } from "@/lib/student-logins";
import type { FormState } from "@/components/action-form";

/** A fresh starting password for one student (lost, forgotten, or never used). Signs them out everywhere. */
export async function resetStudentPassword(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("students.manage");
    refuseInSupportSession(ctx);
    const id = idParam(String(fd.get("id") ?? ""));
    const st = await db.query.students.findFirst({ where: and(eq(s.students.id, id), eq(s.students.schoolId, ctx.school.id)) });
    if (!st?.userId) throw new UserError("That student has no login yet.");
    const visible = await visibleStreamIds(ctx);
    if (visible) {
      const mine = await db.select({ streamId: s.enrolments.streamId }).from(s.enrolments).where(eq(s.enrolments.studentId, id));
      if (!mine.some((m) => visible.includes(m.streamId))) throw new UserError("Student not found.");
    }
    const pw = await resetStartingPassword(st.userId);
    await audit(ctx, "students.login_reset", "student", id, {});
    revalidatePath(`/students/${id}`);
    return `New starting password for ${st.firstName}: ${pw}  They must choose their own when they sign in.`;
  });
}

/** Logins for every student in the school who has none (students added before every student got one). */
export async function makeMissingLogins(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("students.manage");
    refuseInSupportSession(ctx);
    const n = await backfillStudentLogins(ctx.school.id);
    await audit(ctx, "students.logins_made", "school", ctx.school.id, { count: n });
    revalidatePath("/students/logins");
    return n ? `Made logins for ${n} student${n === 1 ? "" : "s"}. Print their starting passwords below.` : "Every student already has a login.";
  });
}
