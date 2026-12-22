"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { refuseInSupportSession, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { readField } from "@/lib/form";
import { recoveryProblem } from "@/lib/safety-net-rules";
import { approveRecovery, cancelRecovery, holdFor, placeHold, releaseHold, requestRecovery, scheduleErasure } from "@/lib/safety-net";
import type { FormState } from "@/components/action-form";

/* Erasure, recovery and legal holds for a school's students (C-EDU-055). Private biodata permission (school admins) needed for all of it. */
async function admin() {
  const ctx = await requirePerm("students.private");
  refuseInSupportSession(ctx);
  return ctx;
}
const reason = (fd: FormData) => readField(fd, "reason", z.string().trim().min(10, "Give a reason of at least 10 characters").max(500));

export async function eraseStudent(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await admin();
    const studentId = readField(fd, "studentId", z.uuid());
    const requestId = String(fd.get("requestId") ?? "").trim() || null;
    if (requestId) {
      const r = await db.query.dataRequests.findFirst({ where: and(eq(s.dataRequests.id, requestId), eq(s.dataRequests.schoolId, ctx.school.id)) });
      if (!r) throw new UserError("That data request isn't this school's.");
    }
    if (readField(fd, "confirm", z.string().optional()) !== "ERASE") throw new UserError("Type ERASE to confirm.");
    const e = await scheduleErasure(ctx, { studentId, reason: reason(fd), requestId });
    revalidatePath("/students"); revalidatePath("/students/erasures");
    return `The student is hidden and can't sign in. Their personal data will be wiped on ${e.eraseAfter.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} unless two people approve a recovery before then.`;
  });
}

export async function askRecovery(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await admin();
    await requestRecovery(ctx, readField(fd, "id", z.uuid()), reason(fd));
    revalidatePath("/students/erasures");
    return "Recovery asked for. Another admin must approve it.";
  });
}

export async function approveRecoveryAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await admin();
    const st = await approveRecovery(ctx, readField(fd, "id", z.uuid()), (e) => recoveryProblem(e, ctx.user.id));
    revalidatePath("/students"); revalidatePath("/students/erasures");
    return `${st.firstName} ${st.lastName} is back, as before the erasure was asked for.`;
  });
}

export async function cancelRecoveryAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await admin();
    await cancelRecovery(ctx, readField(fd, "id", z.uuid()));
    revalidatePath("/students/erasures");
    return "Recovery request withdrawn. The erasure stays scheduled.";
  });
}

export async function holdStudent(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await admin();
    const studentId = readField(fd, "studentId", z.uuid());
    const st = await db.query.students.findFirst({ where: and(eq(s.students.id, studentId), eq(s.students.schoolId, ctx.school.id)) });
    if (!st) throw new UserError("Student not found.");
    if (await holdFor(st)) throw new UserError("A legal hold already stands on this record.");
    await placeHold(ctx, { scope: "student", targetId: st.id, schoolId: ctx.school.id, reason: reason(fd), caseRef: String(fd.get("caseRef") ?? "").trim().slice(0, 100) || null });
    revalidatePath(`/students/${st.id}`);
    return "Legal hold placed. This record can't be erased while it stands.";
  });
}

export async function releaseStudentHold(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await admin();
    const id = readField(fd, "id", z.uuid());
    const h = await db.query.legalHolds.findFirst({ where: and(eq(s.legalHolds.id, id), eq(s.legalHolds.schoolId, ctx.school.id), eq(s.legalHolds.scope, "student")) });
    if (!h) throw new UserError("Only holds this school placed on a student can be released here.");
    await releaseHold(ctx, id);
    revalidatePath(`/students/${h.targetId}`);
    return "Legal hold released.";
  });
}
