"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, count, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { nest } from "@/lib/form";
import { applicationSchema, applicationStatusSchema } from "@/lib/validation";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";

export async function createApplication(_: FormState, fd: FormData): Promise<FormState> {
  let id = "";
  const res = await attempt(async () => {
    const ctx = await requirePerm("admissions.manage");
    const data = applicationSchema.parse(nest(fd, ["documents.birthCertificate", "documents.reportCard", "documents.photo"]));
    const level = await db.query.levels.findFirst({ where: and(eq(s.levels.id, data.academic.levelId), eq(s.levels.schoolId, ctx.school.id)) });
    if (!level) throw new UserError("Choose a class from this school");
    const [{ n }] = await db.select({ n: count() }).from(s.applications).where(eq(s.applications.schoolId, ctx.school.id));
    const docsComplete = Object.values(data.documents).every(Boolean);
    const [app] = await db.insert(s.applications).values({
      schoolId: ctx.school.id,
      ref: `APP-${new Date().getFullYear() + 1}-${String(n + 1).padStart(4, "0")}`,
      applicantName: `${data.student.firstName} ${data.student.lastName}`,
      levelId: level.id,
      status: docsComplete ? "applied" : "docs_missing",
      data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([a, b]) => [a, String(b ?? "")]))])),
    }).returning();
    await audit(ctx, "admissions.create", "application", app.id, { ref: app.ref });
    id = app.id;
  });
  if (res?.error) return res;
  revalidatePath("/admissions");
  redirect(`/admissions?created=${id}`);
}

export async function updateApplicationStatus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("admissions.manage");
    const v = applicationStatusSchema.parse(Object.fromEntries(fd));
    if (v.status === "interview_set" && !v.interviewAt) throw new UserError("Pick an interview date and time");
    const current = await db.query.applications.findFirst({ where: and(eq(s.applications.id, v.id), eq(s.applications.schoolId, ctx.school.id)) });
    if (!current) throw new UserError("Application not found");
    if (current.status === "enrolled") throw new UserError("This applicant is already enrolled");
    const [app] = await db.update(s.applications).set({
      status: v.status,
      interviewAt: v.interviewAt ? new Date(`${v.interviewAt}+03:00`) : undefined, // Africa/Kampala
      decisionNote: v.decisionNote,
      updatedAt: new Date(),
    }).where(and(eq(s.applications.id, v.id), eq(s.applications.schoolId, ctx.school.id))).returning();
    await audit(ctx, "admissions.status", "application", app.id, { status: v.status });
    revalidatePath("/admissions");
    return `Moved to ${v.status.replace(/_/g, " ")}.`;
  });
}
