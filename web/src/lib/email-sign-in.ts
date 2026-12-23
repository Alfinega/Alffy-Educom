import "server-only";
import { fill } from "./i18n-dict";
import { tForUser } from "./i18n";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { emailLayout, escapeHtml, sendMail, teamInbox } from "./mail";
import { loginBlock } from "./safety";

/* Signing in with an emailed code or link (C-EDU-050). It replaces the password, never two-step sign-in: anyone who has
   two-step sign-in, or whose role requires it, keeps signing in with password and code (or a passkey). */

type U = typeof s.users.$inferSelect;

/** Why this person can't sign in by email, or null. The reason is for logs and the second step; the send step never reveals it. */
export async function emailSignInBlock(u: U | undefined | null): Promise<string | null> {
  if (!u || u.deletedAt) return "That email has no EDUCOM account.";
  if (u.lockedUntil && u.lockedUntil > new Date()) return "Too many failed attempts. Try again in a few minutes.";
  const blocked = await loginBlock(u.id, u.systemRole);
  if (blocked) return blocked;
  if (u.twoFactorEnabled || u.mfaRequired || u.systemRole === "system_master" || u.systemRole === "system_admin") return TWO_STEP;
  const ms = await db.select({ role: s.memberships.role, settings: s.schools.settings }).from(s.memberships).innerJoin(s.schools, eq(s.schools.id, s.memberships.schoolId)).where(eq(s.memberships.userId, u.id));
  if (ms.some((m) => ((m.settings.security?.mfaRoles ?? []) as string[]).includes(m.role))) return TWO_STEP;
  return null;
}
export const TWO_STEP = "Your account uses two-step sign-in, so sign in with your password and code instead.";

export const findActiveUser = (email: string) => db.query.users.findFirst({ where: and(eq(s.users.email, email.trim().toLowerCase()), isNull(s.users.deletedAt)) });

const base = () => (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");

/** Sends the code, only when the person may sign in this way; otherwise nothing is sent and the page says the same either way. */
export async function sendSignInCode(email: string, otp: string) {
  const u = await findActiveUser(email);
  if (await emailSignInBlock(u)) return;
  const { t, dir } = await tForUser(u!.id);
  const lines = [fill(t("Your EDUCOM sign-in code is %s."), otp), t("It works once, for 10 minutes. If you didn't ask for it, ignore this email: no one can sign in without the code.")];
  await sendMail({ to: u!.email, subject: fill(t("%s is your EDUCOM sign-in code"), otp), text: lines.join("\n\n"),
    html: emailLayout(escapeHtml(t("Your sign-in code")), [`<span style="font-size:28px;letter-spacing:6px;font-weight:bold">${escapeHtml(otp)}</span>`, escapeHtml(lines[1])], undefined, { dir }), replyTo: teamInbox() || undefined });
}

/** Sends the link. It opens an EDUCOM page with a Continue button rather than signing in straight away, so mail scanners that
 *  open links can't use it up. */
export async function sendSignInLink(email: string, token: string) {
  const u = await findActiveUser(email);
  if (await emailSignInBlock(u)) return;
  const url = `${base()}/login/link?token=${encodeURIComponent(token)}`;
  const { t, dir } = await tForUser(u!.id);
  const once = t("The link works once, for 10 minutes. If you didn't ask for it, ignore this email.");
  const text = [`${t("Sign in to EDUCOM")}: ${url}`, once].join("\n\n");
  await sendMail({ to: u!.email, subject: t("Your EDUCOM sign-in link"), text,
    html: emailLayout(escapeHtml(t("Sign in to EDUCOM")), [`<a href="${escapeHtml(url)}" style="display:inline-block;background:#0b1f3a;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">${escapeHtml(t("Sign in to EDUCOM"))}</a>`, escapeHtml(once)], undefined, { dir }), replyTo: teamInbox() || undefined });
}

/** A simple fixed-window limit kept in rate_limits (server actions call Better Auth directly, so its HTTP limits don't apply).
 *  Returns false when the limit is reached. Keys start "educom:" so they never clash with Better Auth's own. */
export async function underLimit(key: string, max: number, windowSec: number): Promise<boolean> {
  const now = Date.now(), k = `educom:${key}`;
  const [row] = await db.insert(s.rateLimits).values({ id: crypto.randomUUID(), key: k, count: 1, lastRequest: now })
    .onConflictDoUpdate({ target: s.rateLimits.key, set: {
      count: sql`case when ${s.rateLimits.lastRequest} < ${now - windowSec * 1000} then 1 else ${s.rateLimits.count} + 1 end`,
      lastRequest: sql`case when ${s.rateLimits.lastRequest} < ${now - windowSec * 1000} then ${now} else ${s.rateLimits.lastRequest} end`,
    } }).returning({ count: s.rateLimits.count });
  return row.count <= max;
}
