"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { alumniSchema, transcriptSchema } from "@/lib/validation";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";

async function graduate(schoolId: string, id: string) {
  const st = await db.query.students.findFirst({ where: and(eq(s.students.id, id), eq(s.students.schoolId, schoolId), eq(s.students.status, "graduated")) });
  if (!st) throw new UserError("Choose a graduate of this school");
  return st;
}

export async function saveAlumnus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("alumni.manage");
    const v = alumniSchema.parse(Object.fromEntries(fd));
    const st = await graduate(ctx.school.id, v.studentId);
    const row = { email: v.email ?? null, phone: v.phone ?? null, occupation: v.occupation ?? null, contactOk: v.contactOk, updatedAt: new Date() };
    await db.insert(s.alumni).values({ studentId: st.id, schoolId: ctx.school.id, graduatedYear: st.createdAt.getFullYear().toString(), ...row }).onConflictDoUpdate({ target: s.alumni.studentId, set: row });
    await audit(ctx, "alumni.update", "student", st.id);
    revalidatePath("/alumni");
    return "Alumni record saved.";
  });
}

export async function requestTranscript(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("alumni.manage");
    const v = transcriptSchema.parse(Object.fromEntries(fd));
    await graduate(ctx.school.id, v.studentId);
    await db.insert(s.transcriptRequests).values({ schoolId: ctx.school.id, studentId: v.studentId, purpose: v.purpose });
    revalidatePath("/alumni");
    return "Transcript request logged.";
  });
}

export async function decideTranscript(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("alumni.manage");
    const { id, status } = z.object({ id: z.uuid(), status: z.enum(["issued", "rejected"]) }).parse(Object.fromEntries(fd));
    await db.update(s.transcriptRequests).set({ status, issuedAt: status === "issued" ? new Date() : null }).where(and(eq(s.transcriptRequests.id, id), eq(s.transcriptRequests.schoolId, ctx.school.id)));
    await audit(ctx, `transcript.${status}`, "transcript", id);
    revalidatePath("/alumni");
    return status === "issued" ? "Marked as issued." : "Request rejected.";
  });
}
