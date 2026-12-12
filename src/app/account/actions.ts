"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { endSessions, requireCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { hashPassword, verifyPassword } from "@/lib/password";
import { hashCode, newSecret, recoveryCodes, seal, unseal, verifyTotp } from "@/lib/totp";
import type { FormState } from "@/components/action-form";

const pwSchema = z.object({
  current: z.string().min(1, "Enter your current password"),
  next: z.string().min(10, "Use at least 10 characters").max(200),
  confirm: z.string(),
}).refine((v) => v.next === v.confirm, { message: "The two new passwords don't match", path: ["confirm"] })
  .refine((v) => v.next !== v.current, { message: "Choose a password you haven't used here", path: ["next"] });

export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = pwSchema.parse(Object.fromEntries(fd));
    const u = await db.query.users.findFirst({ where: eq(s.users.id, ctx.user.id) });
    if (!u || !(await verifyPassword(v.current, u.passwordHash))) throw new UserError("Your current password isn't right.");
    await db.update(s.users).set({ passwordHash: await hashPassword(v.next), mustChangePassword: false }).where(eq(s.users.id, u.id));
    await endSessions(u.id, ctx.sessionId); // everyone else signed in as you is signed out
    await audit(ctx, "account.password_changed", "user", u.id);
    revalidatePath("/", "layout");
    return "Password changed. Any other devices signed in as you have been signed out.";
  });
}

export async function startMfa(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    if (ctx.user.mfaOn) throw new UserError("Two-step sign-in is already on.");
    await db.update(s.users).set({ mfaSecret: seal(newSecret()) }).where(eq(s.users.id, ctx.user.id));
    revalidatePath("/account");
    return "Scan the code with your authenticator app, then type the 6-digit code to finish.";
  });
}

export async function confirmMfa(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const u = await db.query.users.findFirst({ where: eq(s.users.id, ctx.user.id) });
    if (!u?.mfaSecret || u.mfaEnabledAt) throw new UserError("Start the setup first.");
    const step = verifyTotp(unseal(u.mfaSecret), String(fd.get("code") ?? ""));
    if (step == null) throw new UserError("That code didn't match. Check the time on your phone is set automatically, then try the newest code.");
    const codes = recoveryCodes();
    await db.update(s.users).set({ mfaEnabledAt: new Date(), mfaLastStep: step, mfaRecovery: codes.map(hashCode) }).where(eq(s.users.id, u.id));
    await audit(ctx, "account.mfa_on", "user", u.id);
    // No revalidate here: the page would re-render without this form and the codes would vanish before they are saved.
    return `Two-step sign-in is on. Save these one-time recovery codes somewhere safe; they are shown only once: ${codes.join("  ")}  Then reload this page.`;
  });
}

export async function disableMfa(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const u = await db.query.users.findFirst({ where: eq(s.users.id, ctx.user.id) });
    if (!u?.mfaEnabledAt || !u.mfaSecret) throw new UserError("Two-step sign-in is already off.");
    if (ctx.needsMfaSetup || u.mfaRequired || u.systemRole === "system_master" || u.systemRole === "system_admin" ||
      ctx.memberships.some((m) => (ctx.school.settings.security?.mfaRoles as string[] | undefined)?.includes(m.role)))
      throw new UserError("Your school or role requires two-step sign-in, so it can't be turned off.");
    if (verifyTotp(unseal(u.mfaSecret), String(fd.get("code") ?? ""), u.mfaLastStep) == null) throw new UserError("That code didn't match.");
    await db.update(s.users).set({ mfaEnabledAt: null, mfaSecret: null, mfaRecovery: [], mfaLastStep: null }).where(eq(s.users.id, u.id));
    await audit(ctx, "account.mfa_off", "user", u.id);
    revalidatePath("/account");
    return "Two-step sign-in is off.";
  });
}

export async function newRecoveryCodes(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    if (!ctx.user.mfaOn) throw new UserError("Turn on two-step sign-in first.");
    const codes = recoveryCodes();
    await db.update(s.users).set({ mfaRecovery: codes.map(hashCode) }).where(eq(s.users.id, ctx.user.id));
    await audit(ctx, "account.recovery_codes", "user", ctx.user.id);
    return `New recovery codes (the old ones no longer work): ${codes.join("  ")}`;
  });
}

export async function endSession(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const id = String(fd.get("id"));
    if (id === "others") await endSessions(ctx.user.id, ctx.sessionId);
    else await db.delete(s.sessions).where(and(eq(s.sessions.id, id), eq(s.sessions.userId, ctx.user.id)));
    await audit(ctx, "account.session_ended", "user", ctx.user.id);
    if (id === ctx.sessionId) redirect("/login");
    revalidatePath("/account");
    return "Signed out.";
  });
}
