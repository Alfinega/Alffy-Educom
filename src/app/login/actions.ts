"use server";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { createSession, destroySession, getPendingMfa, requireCtx } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { loginSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { activeSanctions, loginBlock } from "@/lib/safety";
import { hashCode, unseal, verifyTotp } from "@/lib/totp";
import type { FormState } from "@/components/action-form";

/** ASSUMPTION (spec 5.7 asks for slow-down + CAPTCHA, no CAPTCHA provider yet): 5 failures within 15 minutes lock the account for 15 minutes. */
const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60_000;

type U = typeof s.users.$inferSelect;
const lockedMsg = (u: U) => `Too many failed attempts. Try again after ${u.lockedUntil!.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" })}.`;

async function recordFailure(u: U) {
  const fresh = u.firstFailedAt && Date.now() - u.firstFailedAt.getTime() < WINDOW_MS;
  const fails = fresh ? u.failedLogins + 1 : 1;
  await db.update(s.users).set({
    failedLogins: fails, firstFailedAt: fresh ? u.firstFailedAt : new Date(),
    lockedUntil: fails >= MAX_FAILS ? new Date(Date.now() + WINDOW_MS) : null,
  }).where(eq(s.users.id, u.id));
  await audit(null, fails >= MAX_FAILS ? "auth.locked" : "auth.failed", "user", u.id, { fails });
}

async function defaultSchool(u: U) {
  const locked = new Set((await activeSanctions(u.id)).filter((x) => x.level >= 4).map((x) => x.schoolId));
  const ms = await db.select({ schoolId: s.memberships.schoolId }).from(s.memberships).where(eq(s.memberships.userId, u.id));
  const m = ms.find((x) => !locked.has(x.schoolId));
  return m?.schoolId ?? (u.systemRole ? (await db.query.schools.findFirst())?.id ?? null : null);
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: "Enter your email and password." };
  const user = await db.query.users.findFirst({ where: and(eq(s.users.email, parsed.data.email), isNull(s.users.deletedAt)) });
  // Same message and similar timing whether or not the account exists.
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA");
  if (user?.lockedUntil && user.lockedUntil > new Date()) return { error: lockedMsg(user) };
  if (!user || !ok) {
    if (user) await recordFailure(user);
    return { error: "That email and password don't match." };
  }
  const blocked = await loginBlock(user.id, user.systemRole);
  if (blocked) return { error: blocked };
  const schoolId = await defaultSchool(user);
  if (!schoolId) return { error: "Your account isn't linked to a school yet." };
  const school = await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId) });
  await db.update(s.users).set({ failedLogins: 0, firstFailedAt: null, lockedUntil: null, lastLoginAt: new Date() }).where(eq(s.users.id, user.id));
  const mfa = !!user.mfaEnabledAt;
  await createSession(user.id, schoolId, { mfaPassed: !mfa, maxSessions: school?.settings.security?.maxSessions });
  await audit({ user: { id: user.id }, school: { id: schoolId } }, mfa ? "auth.password_ok" : "auth.login", "user", user.id);
  redirect(mfa ? "/login/mfa" : "/");
}

/** Second step: a 6-digit code from the authenticator app, or a one-time recovery code. */
export async function verifyMfa(_: FormState, fd: FormData): Promise<FormState> {
  const p = await getPendingMfa();
  if (!p) redirect("/login");
  const u = p.user;
  if (u.lockedUntil && u.lockedUntil > new Date()) return { error: lockedMsg(u) };
  const code = String(fd.get("code") ?? "").trim().toLowerCase();
  let step: number | null = null, recovery = false;
  if (/^\d{6}$/.test(code.replace(/\s/g, "")) && u.mfaSecret) step = verifyTotp(unseal(u.mfaSecret), code, u.mfaLastStep);
  else if (/^[a-z0-9]{4}-[a-z0-9]{4}$/.test(code)) recovery = u.mfaRecovery.includes(hashCode(code));
  if (step == null && !recovery) {
    await recordFailure(u);
    return { error: "That code didn't work. Codes change every 30 seconds; try the current one." };
  }
  await db.update(s.users).set({
    failedLogins: 0, firstFailedAt: null,
    ...(step != null ? { mfaLastStep: step } : { mfaRecovery: u.mfaRecovery.filter((h) => h !== hashCode(code)) }),
  }).where(eq(s.users.id, u.id));
  await db.update(s.sessions).set({ mfaPassed: true }).where(eq(s.sessions.id, p.session.id));
  await audit({ user: { id: u.id }, school: p.session.activeSchoolId ? { id: p.session.activeSchoolId } : null }, recovery ? "auth.login_recovery_code" : "auth.login", "user", u.id, { mfa: true });
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

/** One login, many schools (decision 22): switch the active school for this session. */
export async function switchSchool(fd: FormData) {
  const ctx = await requireCtx();
  const schoolId = String(fd.get("schoolId"));
  if (!ctx.allSchools.some((x) => x.id === schoolId) && !ctx.user.systemRole) return;
  await db.update(s.sessions).set({ activeSchoolId: schoolId }).where(eq(s.sessions.id, ctx.sessionId));
  redirect("/");
}
