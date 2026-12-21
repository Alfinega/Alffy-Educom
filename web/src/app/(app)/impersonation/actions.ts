"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { auth, defaultSchool } from "@/lib/better-auth";
import { Forbidden, requireCtx, type Ctx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { endImpersonation, sweepImpersonations } from "@/lib/impersonation";
import { approvalProblem, canRequest, MAX_MINUTES, MIN_MINUTES, REQUEST_VALID_HOURS, targetProblem } from "@/lib/impersonation-rules";
import { loginBlock } from "@/lib/safety";
import type { FormState } from "@/components/action-form";
import { readField } from "@/lib/form";

async function staff(): Promise<Ctx> {
  const ctx = await requireCtx();
  if (ctx.impersonation) throw new Forbidden("Stop the support session first.");
  if (!canRequest(ctx.user.systemRole)) throw new Forbidden("Only EDUCOM System Admins and System Masters can do this.");
  if (!ctx.user.mfaOn) throw new Forbidden("Turn on two-step sign-in first.");
  return ctx;
}

const requestSchema = z.object({
  email: z.email("Enter the person's email").transform((x) => x.trim().toLowerCase()),
  reason: z.string().trim().min(15, "Write the reason in full (at least 15 characters)").max(1000),
  minutes: z.coerce.number().int().min(MIN_MINUTES, `At least ${MIN_MINUTES} minutes`).max(MAX_MINUTES, `At most ${MAX_MINUTES} minutes`),
  silent: z.literal("on").optional(),
  silentReason: z.string().trim().max(300).optional(),
}).refine((v) => !v.silent || (v.silentReason ?? "").length >= 3, { message: "Give the legal hold or safeguarding case reference", path: ["silentReason"] });

export async function requestImpersonation(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const v = requestSchema.parse(Object.fromEntries(fd));
    const target = await db.query.users.findFirst({ where: eq(s.users.email, v.email) });
    const bad = targetProblem(ctx.user.id, target) ?? (target ? await loginBlock(target.id, target.systemRole) : null);
    if (bad || !target) throw new UserError(bad ?? "There is no active account with that email.");
    const open = await db.query.impersonations.findFirst({ where: and(eq(s.impersonations.requestedBy, ctx.user.id), eq(s.impersonations.targetUserId, target.id), inArray(s.impersonations.status, ["pending", "approved", "active"])) });
    if (open) throw new UserError("You already have an open request for this person.");
    const schoolId = await defaultSchool(target.id, null);
    if (!schoolId) throw new UserError("This person isn't linked to a school.");
    const [r] = await db.insert(s.impersonations).values({
      requestedBy: ctx.user.id, targetUserId: target.id, schoolId, reason: v.reason, minutes: v.minutes,
      silentReason: v.silent ? v.silentReason : null, validUntil: new Date(Date.now() + REQUEST_VALID_HOURS * 3600_000),
    }).returning();
    await audit({ user: ctx.user, school: { id: schoolId } }, "impersonation.requested", "impersonation", r.id, { target: target.id, reason: v.reason, minutes: v.minutes, silent: !!v.silent });
    revalidatePath("/impersonation");
    return `Request sent. A second EDUCOM approver${ctx.user.systemRole === "system_master" ? "" : " (a System Master)"} must approve it within ${REQUEST_VALID_HOURS} hours.`;
  });
}

const idOf = (fd: FormData) => z.uuid().parse(fd.get("id"));

export async function decideImpersonation(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    await sweepImpersonations();
    const id = idOf(fd);
    const approve = readField(fd, "decision", z.enum(["approve", "reject"])) === "approve";
    const note = z.string().trim().max(500).optional().parse(fd.get("note") || undefined);
    const r = await db.query.impersonations.findFirst({ where: eq(s.impersonations.id, id) });
    if (!r || r.status !== "pending") throw new UserError("This request is no longer waiting.");
    const requester = await db.query.users.findFirst({ where: eq(s.users.id, r.requestedBy) });
    const problem = approvalProblem(ctx.user, { id: r.requestedBy, systemRole: requester?.systemRole ?? null });
    if (problem && approve) throw new Forbidden(problem);
    if (ctx.user.id === r.requestedBy) throw new Forbidden("Use Cancel for your own request.");
    const [done] = await db.update(s.impersonations).set({ status: approve ? "approved" : "rejected", decidedBy: ctx.user.id, decidedAt: new Date(), decisionNote: note })
      .where(and(eq(s.impersonations.id, id), eq(s.impersonations.status, "pending"))).returning();
    if (!done) throw new UserError("Someone else decided this first.");
    await audit({ user: ctx.user, school: { id: r.schoolId } }, approve ? "impersonation.approved" : "impersonation.rejected", "impersonation", id, { target: r.targetUserId, requestedBy: r.requestedBy, note });
    revalidatePath("/impersonation");
    return approve ? "Approved. The requester can now start the session once." : "Rejected.";
  });
}

export async function cancelImpersonation(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const id = idOf(fd);
    const [r] = await db.update(s.impersonations).set({ status: "cancelled", endedAt: new Date(), endedBy: ctx.user.id })
      .where(and(eq(s.impersonations.id, id), eq(s.impersonations.requestedBy, ctx.user.id), inArray(s.impersonations.status, ["pending", "approved"]))).returning();
    if (!r) throw new UserError("This request can't be cancelled now.");
    await audit({ user: ctx.user, school: { id: r.schoolId } }, "impersonation.cancelled", "impersonation", id, { target: r.targetUserId });
    revalidatePath("/impersonation");
    return "Cancelled.";
  });
}

/** Any System Admin or Master can end a running support session at once (the emergency stop). */
export async function terminateImpersonation(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const r = await endImpersonation(idOf(fd), "ended_by_admin", ctx.user.id);
    if (!r) throw new UserError("That session has already ended.");
    revalidatePath("/impersonation");
    return "Session ended. They have been signed out of it.";
  });
}

async function ba<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof APIError) throw new UserError(e.message);
    throw e;
  }
}

export async function startImpersonation(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(async () => {
    await staff();
    await sweepImpersonations();
    await ba(async () => auth.api.startSupportSession({ body: { requestId: idOf(fd) }, headers: await headers() }));
  });
  if (res?.error) return res;
  revalidatePath("/", "layout");
  redirect("/start");
}

/** The banner's Stop button: ends the support session and returns the staff member to their own. */
export async function stopImpersonation() {
  const out = await auth.api.stopSupportSession({ headers: await headers() }).catch(() => ({ restored: false }));
  revalidatePath("/", "layout");
  redirect(out.restored ? "/impersonation" : "/login");
}
