"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { auth } from "@/lib/better-auth";
import { endSessions, refuseInSupportSession, requireCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { notify } from "@/lib/notifications";
import { confirmSetup, ensurePendingTwoFactor, restartSetup } from "@/lib/two-factor";
import type { FormState } from "@/components/action-form";
import { mutedFromForm } from "@/lib/notice-topics";
import { readField, text } from "@/lib/form";

/** Runs a Better Auth call and turns its errors into messages people can act on. */
async function ba<T>(fn: () => Promise<T>, wrongPassword = "Your password isn't right."): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof APIError) {
      // Breach check (spec 5.3): say so plainly instead of "wrong password".
      if (/data breach|compromised/i.test(e.message)) throw new UserError("That password has appeared in a data breach elsewhere. Choose a different one.");
      if (/failed to check password/i.test(e.message)) throw new UserError("We couldn't check that password against known breaches just now. Try again in a minute.");
      if (/password/i.test(e.message)) throw new UserError(wrongPassword);
      if (/code|otp|totp/i.test(e.message)) throw new UserError("That code didn't match. Check the time on your phone is set automatically, then try the newest code.");
      throw new UserError(e.message);
    }
    throw e;
  }
}

const pwSchema = z.object({
  current: z.string().min(1, "Enter your current password"),
  next: z.string().min(12, "Use at least 12 characters").max(200),
  confirm: z.string(),
}).refine((v) => v.next === v.confirm, { message: "The two new passwords don't match", path: ["confirm"] })
  .refine((v) => v.next !== v.current, { message: "Choose a password you haven't used here", path: ["next"] });

export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const v = pwSchema.parse(Object.fromEntries(fd));
    // revokeOtherSessions: everyone else signed in as you is signed out; this device gets a fresh session.
    await ba(async () => auth.api.changePassword({ body: { currentPassword: v.current, newPassword: v.next, revokeOtherSessions: true }, headers: await headers() }), "Your current password isn't right.");
    await db.update(s.users).set({ mustChangePassword: false, startingPassword: null }).where(eq(s.users.id, ctx.user.id)); // the printed starting password stops working, so forget it
    await audit(ctx, "account.password_changed", "user", ctx.user.id);
    await notify(ctx.user.id, { kind: "security", title: "Your password was changed", body: "Other devices were signed out. If this wasn't you, contact your school now.", href: "/account" });
    revalidatePath("/", "layout");
    return "Password changed. Any other devices signed in as you have been signed out.";
  });
}

const pw = (fd: FormData) => z.string().min(1, "Enter your password").parse(fd.get("password"));

/** Starts setup: the page then shows the QR code and the key at once. Nothing turns on until a code is confirmed. */
export async function startMfa(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (ctx.user.mfaOn) throw new UserError("Two-step sign-in is already on.");
    await ensurePendingTwoFactor(ctx.user.id);
    revalidatePath("/account");
    return "Scan the code with your authenticator app, then type the 6-digit code to finish.";
  });
}

export async function confirmMfa(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const code = readField(fd, "code", text(40)).replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) throw new UserError("Type the 6-digit code your authenticator app shows for EDUCOM.");
    // Turning it on by choice also needs the password; when the role requires it right after sign-in, the code is enough.
    if (!ctx.needsMfaSetup) await ba(async () => auth.api.verifyPassword({ body: { password: pw(fd) }, headers: await headers() }));
    await confirmSetup(ctx.user.id, code); // also sets users.updated_at, which starts the 10 minutes the backup codes show
    await audit(ctx, "account.mfa_on", "user", ctx.user.id);
    await notify(ctx.user.id, { kind: "security", title: "Two-step sign-in is on", body: "Sign-ins now need a code from your authenticator app or a prompt on a signed-in device.", href: "/account" });
    revalidatePath("/account"); // the page now shows the backup codes for the next 10 minutes
    return "Two-step sign-in is on. Save your backup codes below.";
  });
}

/** Throws away the key shown and makes a new one (when codes never match, e.g. an old EDUCOM entry in the app). */
export async function newMfaKey(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    await restartSetup(ctx.user.id, ctx.user.email);
    await audit(ctx, "account.mfa_new_key", "user", ctx.user.id);
    revalidatePath("/account");
    return "New key made. Delete any older EDUCOM entry in your authenticator app, then add this one.";
  });
}

export async function cancelMfaSetup(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (ctx.user.mfaOn) throw new UserError("Two-step sign-in is already on.");
    await db.delete(s.twoFactors).where(eq(s.twoFactors.userId, ctx.user.id));
    revalidatePath("/account");
    return "Setup cancelled.";
  });
}

export async function disableMfa(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const u = await db.query.users.findFirst({ where: eq(s.users.id, ctx.user.id) });
    if (!u?.twoFactorEnabled) throw new UserError("Two-step sign-in is already off.");
    if (u.mfaRequired || u.systemRole === "system_master" || u.systemRole === "system_admin" ||
      ctx.memberships.some((m) => (ctx.school.settings.security?.mfaRoles as string[] | undefined)?.includes(m.role)))
      throw new UserError("Your school or role requires two-step sign-in, so it can't be turned off.");
    await ba(async () => auth.api.disableTwoFactor({ body: { password: pw(fd) }, headers: await headers() }));
    await audit(ctx, "account.mfa_off", "user", u.id);
    await notify(u.id, { kind: "security", title: "Two-step sign-in was turned off", body: "If this wasn't you, change your password now.", href: "/account" });
    revalidatePath("/account");
    return "Two-step sign-in is off.";
  });
}

export async function newRecoveryCodes(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (!ctx.user.mfaOn) throw new UserError("Turn on two-step sign-in first.");
    const res = await ba(async () => auth.api.generateBackupCodes({ body: { password: pw(fd) }, headers: await headers() }));
    await audit(ctx, "account.recovery_codes", "user", ctx.user.id);
    await notify(ctx.user.id, { kind: "security", title: "New backup codes made", body: "The old ones no longer work.", href: "/account" });
    return `New backup codes (the old ones no longer work): ${res.backupCodes.join("  ")}`;
  });
}

export async function endSession(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const id = readField(fd, "id", z.string().trim().min(1).max(200));
    if (id === "others") await endSessions(ctx.user.id, ctx.sessionId);
    else await db.delete(s.sessions).where(and(eq(s.sessions.id, id), eq(s.sessions.userId, ctx.user.id)));
    await audit(ctx, "account.session_ended", "user", ctx.user.id);
    if (id === ctx.sessionId) redirect("/login");
    revalidatePath("/account");
    return "Signed out.";
  });
}

/** Saves which school notice topics this person gets in the app (C-EDU-017). Safety and approval notices always arrive. */
export async function saveNoticeSettings(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const muted = mutedFromForm(fd);
    await db.update(s.users).set({ mutedTopics: muted }).where(eq(s.users.id, ctx.user.id));
    await audit(ctx, "account.notice_settings", "user", ctx.user.id, { muted });
    revalidatePath("/account");
    return muted.length ? `Saved. You won't get ${muted.length} kind${muted.length === 1 ? "" : "s"} of notice.` : "Saved. You get every kind of notice.";
  });
}
