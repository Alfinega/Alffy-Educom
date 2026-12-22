"use server";
import { revalidatePath } from "next/cache";
import { COUNTRY_CODES } from "@/lib/currency";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requireCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { payoutApprovalProblem } from "@/lib/chain-rules";
import { checkPayoutAccount, payoutAccountsOf, payoutBlockerFor, setClearance } from "@/lib/payouts";
import { formatUGX } from "@/lib/money";
import type { FormState } from "@/components/action-form";
import { isSystemStaff } from "@/lib/chain-rules";
import { createSchool } from "@/lib/onboarding";
import { sendWelcome } from "@/lib/welcome-mail";
import { STAGES } from "@/lib/onboarding-plan";
import { recordOutage } from "@/lib/outages";

/**
 * Release a scheduled fee settlement from EDUCOM escrow to the school (spec 5.2, decision on escrow).
 * The school's finance office schedules it from /fees; only EDUCOM (System Admin or Master) releases it.
 * SANDBOX: no money moves yet; the bank or mobile-money payout adapter is still to be connected.
 */
export async function releasePayout(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const problem = payoutApprovalProblem({ id: ctx.user.id, systemRole: ctx.user.systemRole });
    if (problem) throw new Forbidden(problem);
    const id = z.uuid().parse(fd.get("id"));
    const due = await db.query.settlements.findFirst({ where: eq(s.settlements.id, id) });
    if (!due || due.status !== "scheduled") throw new UserError("That payout has already been released.");
    const blocked = await payoutBlockerFor(due.schoolId);
    if (blocked) throw new UserError(blocked);
    const { current } = await payoutAccountsOf(due.schoolId);
    const school = await db.query.schools.findFirst({ where: eq(s.schools.id, due.schoolId), columns: { currency: true } });
    const [st] = await db.update(s.settlements).set({ status: "paid", paidAt: new Date(), approvedBy: ctx.user.id })
      .where(and(eq(s.settlements.id, id), eq(s.settlements.status, "scheduled"))).returning();
    if (!st) throw new UserError("That payout has already been released.");
    await audit({ ...ctx, school: { id: st.schoolId } }, "fees.payout.released", "settlement", st.id, { amount: st.amount, sandbox: true, payoutAccount: current?.id ?? null, last4: current?.accountNumber.slice(-4) ?? null });
    revalidatePath("/platform");
    revalidatePath("/fees");
    return `Released ${formatUGX(st.amount, school?.currency)} to the school (sandbox: no money moved).`;
  });
}

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date");
const newSchoolSchema = z.object({
  name: z.string().trim().min(3, "Give the school's name").max(120),
  code: opt(20),
  country: z.enum(COUNTRY_CODES, "Pick a country from the list.").default("UG"),
  district: opt(60), address: opt(200), phone: opt(30), email: z.union([z.literal(""), z.email("Check the school email")]).optional().transform((v) => v || null),
  yearName: z.string().trim().min(2, "Name the year, e.g. 2027").max(20),
  yearStarts: day, yearEnds: day,
  adminName: z.string().trim().min(3, "Give the admin's name").max(120),
  adminEmail: z.email("Check the admin's email"),
  adminPhone: opt(30),
});

/** Spec 2.x onboarding: EDUCOM (System Admin or Master) sets up a new school and its first Institution Admin. */
export async function onboardSchool(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    if (!isSystemStaff(ctx.user.systemRole)) throw new Forbidden("Only EDUCOM System Admins and Masters can add schools.");
    const v = newSchoolSchema.parse(Object.fromEntries(fd));
    if (v.yearEnds <= v.yearStarts) throw new UserError("The year must end after it starts.");
    const stages = STAGES.map((x) => x.value).filter((x) => fd.has(`stage_${x}`));
    const r = await createSchool(ctx, { ...v, stages });
    revalidatePath("/platform");
    const mailed = await sendWelcome({ schoolName: r.school.name, code: r.school.code, adminName: v.adminName, adminEmail: r.admin.email, trialEndsOn: r.trialEndsOn, newAccount: !!r.temp });
    await audit({ ...ctx, school: { id: r.school.id } }, "school.welcome_email", "school", r.school.id, { to: r.admin.email, sent: mailed.ok, error: mailed.ok ? null : mailed.error ?? null });
    const note = mailed.ok ? ` A welcome email went to ${r.admin.email}.` : ` The welcome email didn't go (${mailed.error ?? "unknown error"}); tell them yourself.`;
    return r.temp
      ? `Added ${r.school.name} (${r.school.code}) with ${r.levels} classes and ${r.subjects} subjects.${note} ${v.adminName}'s temporary password: ${r.temp}  They choose a new one when they first sign in. Pass it on privately; the email doesn't include it.`
      : `Added ${r.school.name} (${r.school.code}) with ${r.levels} classes and ${r.subjects} subjects.${note} ${v.adminName} already has an EDUCOM account and signs in with it.`;
  });
}

/** Kampala wall-clock "YYYY-MM-DDTHH:mm" (from a datetime-local field) to a Date. Uganda is UTC+3 all year. */
const kampalaTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time").transform((v) => new Date(`${v}:00+03:00`));

/** Spec 5.9: EDUCOM records an outage; students in exams it interrupted get the lost minutes back. */
export async function addOutage(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    if (!isSystemStaff(ctx.user.systemRole)) throw new Forbidden("Only EDUCOM System Admins and Masters can record outages.");
    const v = z.object({
      schoolId: z.union([z.literal(""), z.uuid()]).transform((x) => x || null),
      startedAt: kampalaTime, endedAt: kampalaTime,
      reason: z.string().trim().min(5, "Say what happened").max(300),
    }).parse(Object.fromEntries(fd));
    if (v.endedAt <= v.startedAt) throw new UserError("The outage must end after it starts.");
    if (v.endedAt.getTime() > Date.now() + 5 * 60_000) throw new UserError("Record an outage once it is over.");
    if (v.endedAt.getTime() - v.startedAt.getTime() > 24 * 3600_000) throw new UserError("Outages longer than a day need the exams rescheduled instead.");
    const r = await recordOutage(ctx, v);
    revalidatePath("/platform");
    return `Outage recorded. ${r.credited} exam attempts got their lost minutes back${r.reopened ? `, ${r.reopened} of them reopened` : ""}.`;
  });
}

/* Payout accounts and country clearance (C-EDU-048). */

/** EDUCOM staff record the identity check on a school's payout account and approve it, or turn it down. */
export async function decidePayoutAccount(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const problem = payoutApprovalProblem({ id: ctx.user.id, systemRole: ctx.user.systemRole });
    if (problem) throw new Forbidden("Only EDUCOM (a System Admin or System Master) can check payout accounts.");
    const v = z.object({
      id: z.uuid(), decision: z.enum(["verify", "reject"]),
      registrationNo: z.string().trim().max(60).default(""), tin: z.string().trim().max(20).default(""),
      howConfirmed: z.string().trim().max(300, "Keep it under 300 characters").default(""),
      reason: z.string().trim().max(300).optional().transform((x) => x || null),
    }).parse(Object.fromEntries(fd));
    const r = await checkPayoutAccount(ctx, { ...v, nameMatches: fd.get("nameMatches") === "on" });
    revalidatePath("/platform");
    if (v.decision === "reject") return "Turned down. The school sees the reason.";
    return r.usableFrom && r.usableFrom > new Date() ? `Approved. It replaces the school's earlier account and can be used from ${r.usableFrom.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" })}.` : "Approved. Payouts can go to it now.";
  });
}

/** Mark a country cleared (or not) for collecting and holding school money. System Masters only. */
export async function saveClearance(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    if (ctx.user.systemRole !== "system_master") throw new Forbidden("Only a System Master can change a country's payment clearance.");
    const v = z.object({
      country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use the two-letter country code, like UG"),
      route: opt(120), reference: opt(120), note: opt(300),
      clearedOn: z.union([z.literal(""), day]).optional().transform((x) => x || null),
    }).parse(Object.fromEntries(fd));
    const paymentsCleared = fd.get("paymentsCleared") === "on";
    if (paymentsCleared && (!v.route || !v.reference || !v.clearedOn)) throw new UserError("To mark a country cleared, give the route (licence or partner), its reference and the date.");
    await setClearance(ctx, { ...v, paymentsCleared });
    revalidatePath("/platform");
    return paymentsCleared ? `${v.country} is cleared: real mobile money works there once the provider keys are set.` : `${v.country} is not cleared: payments there stay in sandbox mode.`;
  });
}
