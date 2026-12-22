"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { Forbidden, refuseInSupportSession, requireCtx } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { isSystemStaff } from "@/lib/chain-rules";
import { UserError } from "@/lib/errors";
import { readField } from "@/lib/form";
import { FEATURES } from "@/lib/rbac";
import { ownerEmails } from "@/lib/add-user-rules";
import { createUserWithPassword } from "@/lib/credentials";
import { tempPassword } from "@/lib/authority";
import { applySchoolPenalty, liftSchoolPenalty, placeHold, releaseHold } from "@/lib/safety-net";
import type { FormState } from "@/components/action-form";

async function staff() {
  const ctx = await requireCtx();
  refuseInSupportSession(ctx);
  if (!isSystemStaff(ctx.user.systemRole)) throw new Forbidden("Only EDUCOM System Admins and Masters can do this.");
  return ctx;
}
const school = async (fd: FormData) => {
  const id = readField(fd, "schoolId", z.uuid("Choose a school"));
  if (!(await db.query.schools.findFirst({ where: eq(s.schools.id, id), columns: { id: true } }))) throw new UserError("School not found.");
  return id;
};
const reason = (fd: FormData) => readField(fd, "reason", z.string().trim().min(10, "Give a reason of at least 10 characters").max(500));

/** A step on the school penalty ladder (C-EDU-055). Levels 4 and 5 need a System Master. */
export async function penaliseSchool(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const level = readField(fd, "level", z.coerce.number().int().min(1).max(5));
    if (level >= 4 && ctx.user.systemRole !== "system_master") throw new Forbidden("Suspending or terminating a school needs a System Master.");
    const features = fd.getAll("features").map(String).filter((f) => f in FEATURES);
    const days = readField(fd, "days", z.coerce.number().int().min(0).max(3650));
    const p = await applySchoolPenalty(ctx, { schoolId: await school(fd), level, features, reason: reason(fd), days: days || null });
    revalidatePath("/platform/safety");
    return `Level ${p.level} applied. The school's admins have been told.`;
  });
}

export async function liftPenalty(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    await liftSchoolPenalty(ctx, readField(fd, "id", z.uuid()));
    revalidatePath("/platform/safety");
    return "Lifted. The school's admins have been told.";
  });
}

export async function holdSchool(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const id = await school(fd);
    await placeHold(ctx, { scope: "school", targetId: id, schoolId: id, reason: reason(fd), caseRef: String(fd.get("caseRef") ?? "").trim().slice(0, 100) || null });
    revalidatePath("/platform/safety");
    return "Legal hold placed on the whole school. None of its students' records can be erased while it stands.";
  });
}

export async function releaseAnyHold(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    await releaseHold(ctx, readField(fd, "id", z.uuid()));
    revalidatePath("/platform/safety");
    return "Hold released.";
  });
}

/** Makes a break-glass account. Only an owner (EDUCOM_OWNER_EMAILS) may. It can't sign in until BREAK_GLASS_UNTIL is set. */
export async function makeBreakGlass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    if (ctx.user.systemRole !== "system_master" || !ownerEmails(process.env.EDUCOM_OWNER_EMAILS).includes(ctx.user.email.toLowerCase())) throw new Forbidden("Only an EDUCOM owner can make a break-glass account.");
    const email = readField(fd, "email", z.email("Enter the email for the emergency account").transform((v) => v.toLowerCase()));
    if (await db.query.users.findFirst({ where: eq(s.users.email, email) })) throw new UserError("That email already has an EDUCOM account. Use an address kept only for emergencies.");
    const pw = tempPassword();
    const u = await createUserWithPassword({ email, name: "Break-glass (emergency)" }, pw);
    await db.update(s.users).set({ systemRole: "system_master", breakGlass: true }).where(eq(s.users.id, u.id));
    await db.insert(s.auditLogs).values({ userId: ctx.user.id, action: "security.break_glass_created", entity: "user", entityId: u.id, meta: { email } });
    revalidatePath("/platform/safety");
    return `Break-glass account made for ${email}. Password: ${pw}  Write it down and seal it somewhere safe; it is shown only once. It can't sign in until you set BREAK_GLASS_UNTIL in Vercel to a time within the next 24 hours.`;
  });
}
