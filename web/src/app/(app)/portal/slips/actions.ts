"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { slipAnswerSchema } from "@/lib/validation";
import { todayUG } from "@/lib/queries";
import { slipOpen } from "@/lib/parent-requests";
import { myChildren } from "@/lib/parent-links";
import { slipLearners } from "@/lib/slips";

/** A parent answers a permission slip for their own child and signs by typing their name (C-EDU-038). */
export async function answerSlip(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("portal");
    const v = slipAnswerSchema.parse(Object.fromEntries(fd));
    if (!(await myChildren(ctx.school.id, ctx.user.id)).some((k) => k.st.id === v.studentId)) throw new UserError("This child isn't linked to your account.");
    const slip = await db.query.permissionSlips.findFirst({ where: and(eq(s.permissionSlips.id, v.slipId), eq(s.permissionSlips.schoolId, ctx.school.id)) });
    if (!slip || !(await slipLearners(slip)).some((l) => l.id === v.studentId)) throw new UserError("That slip isn't for this child.");
    if (!slipOpen(slip, todayUG())) throw new UserError("This slip has closed. Contact the school if you need to change your answer.");
    const row = { answer: v.answer, signedName: v.signedName, note: v.note ?? null, answeredBy: ctx.user.id, answeredAt: new Date() };
    await db.insert(s.slipAnswers).values({ slipId: slip.id, studentId: v.studentId, ...row }).onConflictDoUpdate({ target: [s.slipAnswers.slipId, s.slipAnswers.studentId], set: row });
    await audit(ctx, "slip.answer", "permission_slip", slip.id, { student: v.studentId, answer: v.answer, signedName: v.signedName });
    revalidatePath("/portal/slips");
    return v.answer === "yes" ? "Thank you. Your yes has been sent to the school." : "Thank you. Your no has been sent to the school.";
  });
}
