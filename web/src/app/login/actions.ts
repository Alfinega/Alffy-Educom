"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { auth } from "@/lib/better-auth";
import { destroySession, hasPendingTwoFactor, requireCtx } from "@/lib/auth";
import { loginSchema } from "@/lib/validation";
import { explainSignInCode } from "@/lib/two-factor";
import type { FormState } from "@/components/action-form";
import { formId, text, tryReadForm } from "@/lib/form";

/** Better Auth's messages for the cases people actually hit, in EDUCOM's words. */
function message(e: unknown, fallback: string) {
  if (e instanceof APIError) {
    if (e.status === "UNAUTHORIZED" && /email|password/i.test(e.message)) return "That email and password don't match.";
    if (e.status === "TOO_MANY_REQUESTS") return "Too many attempts. Wait a minute, then try again.";
    if (/invalid.*code|otp|totp/i.test(e.message)) return "That code didn't work. Codes change every 30 seconds; try the current one.";
    if (/two.?factor cookie|expired/i.test(e.message)) return "Your sign-in took too long. Start again with your email and password.";
    return e.message || fallback;
  }
  console.error(e);
  return fallback;
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: "Enter your email and password." };
  let twoFactor = false;
  try {
    const res = await auth.api.signInEmail({ body: { email: parsed.data.email, password: parsed.data.password }, headers: await headers() });
    twoFactor = "twoFactorRedirect" in res && !!res.twoFactorRedirect;
  } catch (e) {
    return { error: message(e, "We couldn't sign you in. Try again.") };
  }
  redirect(twoFactor ? "/login/mfa" : "/start");
}

/** Second step: a 6-digit code from the authenticator app, or a one-time backup code. */
export async function verifyMfa(_: FormState, fd: FormData): Promise<FormState> {
  if (!(await hasPendingTwoFactor())) redirect("/login");
  const code = tryReadForm(fd, { code: text(40) })?.code.replace(/\s/g, "") ?? "";
  try {
    if (/^\d{6}$/.test(code)) await auth.api.verifyTOTP({ body: { code }, headers: await headers() });
    else await auth.api.verifyBackupCode({ body: { code }, headers: await headers() });
  } catch (e) {
    const clock = /^\d{6}$/.test(code) ? await explainSignInCode((await headers()).get("cookie") ?? "", code) : null;
    return { error: clock ?? message(e, "That code didn't work.") };
  }
  redirect("/start");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

/** One login, many schools (decision 22): switch the active school for this session. */
export async function switchSchool(fd: FormData) {
  const ctx = await requireCtx();
  const f = tryReadForm(fd, { schoolId: formId });
  if (!f) return;
  const { schoolId } = f;
  if (!ctx.allSchools.some((x) => x.id === schoolId) && !ctx.user.systemRole) return;
  await db.update(s.sessions).set({ activeSchoolId: schoolId }).where(eq(s.sessions.id, ctx.sessionId));
  redirect("/start");
}
