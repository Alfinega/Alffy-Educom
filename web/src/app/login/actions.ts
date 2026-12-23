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
import { underLimit } from "@/lib/email-sign-in";
import { looksLikeEmail } from "@/lib/student-login-rules";
import { tMessage } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

/** Shows a message in the person's language where a translation exists (C-EDU-096). */
async function tx(message: string) { return tMessage((await getT()).t, message); }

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
  // Students without an email sign in with the username their school gave them (C-EDU-052).
  const who = String(fd.get("email") ?? "").trim();
  if (who && !looksLikeEmail(who)) {
    const password = String(fd.get("password") ?? "");
    if (!password) return { error: await tx("Enter your username and password.") };
    let twoStep = false;
    try {
      const res = await auth.api.signInUsername({ body: { username: who.toLowerCase(), password }, headers: await headers() });
      twoStep = !!res && "twoFactorRedirect" in res && !!res.twoFactorRedirect;
    } catch (e) {
      if (e instanceof APIError && e.status === "UNAUTHORIZED") return { error: await tx("That username and password don't match.") };
      return { error: await tx(message(e, "We couldn't sign you in. Try again.")) };
    }
    redirect(twoStep ? "/login/mfa" : "/start");
  }
  const parsed = loginSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: await tx("Enter your email or username, and your password.") };
  let twoFactor = false;
  try {
    const res = await auth.api.signInEmail({ body: { email: parsed.data.email, password: parsed.data.password }, headers: await headers() });
    twoFactor = "twoFactorRedirect" in res && !!res.twoFactorRedirect;
  } catch (e) {
    return { error: await tx(message(e, "We couldn't sign you in. Try again.")) };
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
    return { error: await tx(clock ?? message(e, "That code didn't work.")) };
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

/* Signing in with an emailed code or link (C-EDU-050). The answer is the same whether or not the email can use it. */
const SENT = "If that email belongs to an EDUCOM account that can sign in this way, it is on its way. Check your inbox and spam folder.";

export async function sendEmailSignIn(_: FormState, fd: FormData): Promise<FormState> {
  const f = tryReadForm(fd, { email: text(200), how: text(10) });
  const email = f?.email.trim().toLowerCase() ?? "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: await tx("Enter your email address.") };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // 3 emails per address and 10 per network in 15 minutes, so the inbox can't be flooded and codes can't be farmed.
  if (!(await underLimit(`email-sign-in:to:${email}`, 3, 900)) || !(await underLimit(`email-sign-in:ip:${ip}`, 10, 900))) return { error: await tx("Too many emails asked for. Wait 15 minutes, then try again.") };
  try {
    if (f?.how === "link") await auth.api.signInMagicLink({ body: { email, callbackURL: "/start" }, headers: await headers() });
    else await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" }, headers: await headers() });
  } catch (e) {
    return { error: await tx(message(e, "We couldn't send that just now. Try again in a minute.")) };
  }
  return { ok: await tx(f?.how === "link" ? `${SENT} The link works once, for 10 minutes.` : `${SENT} Then type the 6-digit code below; it works for 10 minutes.`) };
}

export async function signInWithEmailCode(_: FormState, fd: FormData): Promise<FormState> {
  const f = tryReadForm(fd, { email: text(200), code: text(20) });
  const email = f?.email.trim().toLowerCase() ?? "", otp = f?.code.replace(/\s/g, "") ?? "";
  if (!email || !/^\d{6}$/.test(otp)) return { error: await tx("Type your email and the 6-digit code from the email.") };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await underLimit(`email-code:ip:${ip}`, 10, 900))) return { error: await tx("Too many attempts. Wait 15 minutes, then try again.") };
  try {
    await auth.api.signInEmailOTP({ body: { email, otp }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError && e.status === "FORBIDDEN") return { error: await tx(e.message) };
    return { error: await tx(e instanceof APIError && e.status === "TOO_MANY_REQUESTS" ? "Too many attempts. Wait a minute, then try again." : "That code didn't work. Codes work once, for 10 minutes; ask for a new one if needed.") };
  }
  redirect("/start");
}

/** The page the emailed link opens: signing in happens on this button, so a mail scanner opening the link can't use it up. */
export async function openEmailLink(_: FormState, fd: FormData): Promise<FormState> {
  const token = tryReadForm(fd, { token: text(200) })?.token ?? "";
  if (!token) return { error: await tx("This link isn't complete. Ask for a new one.") };
  try {
    await auth.api.magicLinkVerify({ query: { token }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError && e.status === "FORBIDDEN") return { error: await tx(e.message) };
    return { error: await tx("This link has expired or was already used. Ask for a new one.") };
  }
  redirect("/start");
}

/* Passkeys (C-EDU-051). The browser asks the device for the passkey between these two calls. */
type PasskeyResult = { ok: true; options?: unknown } | { ok: false; error: string };

function passkeyMessage(e: unknown) {
  if (e instanceof APIError) {
    if (e.status === "TOO_MANY_REQUESTS") return "Too many attempts. Wait a minute, then try again.";
    if (/not found|isn't known/i.test(e.message)) return "EDUCOM doesn't know that passkey. Sign in with your password, then add a passkey on your account page.";
    if (/challenge/i.test(e.message)) return "That took too long. Try again.";
    if (e.status === "FORBIDDEN" && e.message) return e.message;
    return "That passkey didn't work. Try again, or sign in with your password.";
  }
  console.error(e);
  return "We couldn't sign you in with a passkey. Try again.";
}

export async function passkeySignInOptions(): Promise<PasskeyResult> {
  const ip = ((await headers()).get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  if (!(await underLimit(`educom:passkey:ip:${ip}`, 30, 15 * 60))) return { ok: false, error: await tx("Too many attempts. Wait a few minutes, then try again.") };
  try {
    return { ok: true, options: await auth.api.generatePasskeyAuthenticationOptions({ headers: await headers() }) };
  } catch (e) {
    return { ok: false, error: await tx(passkeyMessage(e)) };
  }
}

export async function passkeySignIn(response: unknown): Promise<PasskeyResult> {
  if (!response || typeof response !== "object") return { ok: false, error: await tx("That passkey didn't work. Try again.") };
  try {
    // The browser's answer goes to Better Auth as is; it checks the signature, the site and the challenge.
    await auth.api.verifyPasskeyAuthentication({ body: { response: response as never }, headers: await headers() });
  } catch (e) {
    return { ok: false, error: await tx(passkeyMessage(e)) };
  }
  redirect("/start");
}

/* QR sign-in (C-EDU-053): the computer's side. */
type QrStart = { ok: true; svg: string; number: number; expiresAt: string } | { ok: false; error: string };

export async function qrStart(): Promise<QrStart> {
  try {
    const r = await auth.api.startQrSignIn({ headers: await headers() });
    const base = (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");
    const QRCode = (await import("qrcode")).default;
    const svg = await QRCode.toString(`${base}/qr/${r.id}`, { type: "svg", margin: 1, width: 220 });
    return { ok: true, svg, number: r.number, expiresAt: r.expiresAt };
  } catch (e) {
    return { ok: false, error: await tx(message(e, "We couldn't make a QR code. Try again.")) };
  }
}

export async function qrStatus(): Promise<string> {
  try {
    return (await auth.api.qrSignInStatus({ headers: await headers() })).status;
  } catch {
    return "none";
  }
}

export async function qrFinish(): Promise<{ ok: false; error: string }> {
  try {
    await auth.api.finishQrSignIn({ headers: await headers() });
  } catch (e) {
    return { ok: false, error: await tx(message(e, "We couldn't finish signing you in. Show a new code.")) };
  }
  redirect("/start");
}
