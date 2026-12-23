import "server-only";
import { dateLocale } from "./i18n-format";
import { fill } from "./i18n-dict";
import { tFor } from "./i18n";
import { and, eq, inArray, lte, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { send } from "./messaging";

/* Support sign-in (impersonation): closing sessions and telling the user. Rules live in impersonation-rules.ts,
   starting and stopping the session in impersonation-plugin.ts (Better Auth). */

type Imp = typeof s.impersonations.$inferSelect;
export type EndReason = "stopped" | "time_up" | "ended_by_admin";

async function log(userId: string | null, schoolId: string | null, action: string, r: Imp, meta: Record<string, unknown> = {}) {
  await db.insert(s.auditLogs).values({ userId, schoolId, action, entity: "impersonation", entityId: r.id, meta: { target: r.targetUserId, requestedBy: r.requestedBy, ...meta } });
}

/** Tell the user someone from EDUCOM was signed in as them, unless a legal hold or safeguarding case says not to. */
async function notify(r: Imp) {
  if (r.silentReason || r.userNotifiedAt) return;
  const u = await db.query.users.findFirst({ where: eq(s.users.id, r.targetUserId) });
  if (!u) return;
  const { t, locale } = await tFor(u.language);
  const fmt = (d: Date | null) => d?.toLocaleString(dateLocale(locale), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) ?? "";
  const body = fill(t("Hello %s. EDUCOM support was signed in to your account from %s to %s (Kampala time), approved by two EDUCOM staff. Reason: %s. You can see this under My account. If you didn't expect it, reply to this email or contact your school."), u.name, fmt(r.startedAt), fmt(r.endedAt ?? new Date()), r.reason);
  try {
    await send(r.schoolId, [{ channel: "email", to: u.email, subject: t("EDUCOM support signed in to your account"), body, kind: "system" }]);
  } catch {
    // Email switched off: the notice still shows on their account page.
  }
  await db.update(s.impersonations).set({ userNotifiedAt: new Date() }).where(eq(s.impersonations.id, r.id));
  await log(null, r.schoolId, "impersonation.user_notified", r);
}

/** End one support session: close the request, delete the session, log it and tell the user. */
export async function endImpersonation(id: string, reason: EndReason, by: string | null) {
  const [r] = await db.update(s.impersonations).set({ status: "ended", endedAt: new Date(), endedBy: by, endReason: reason })
    .where(and(eq(s.impersonations.id, id), eq(s.impersonations.status, "active"))).returning();
  await db.delete(s.sessions).where(eq(s.sessions.impersonationId, id));
  if (!r) return null;
  await log(by, r.schoolId, "impersonation.ended", r, { reason });
  await notify(r);
  return r;
}

/** Close requests and sessions whose time has passed. Cheap; called from pages and on every support-session request. */
export async function sweepImpersonations() {
  const now = new Date();
  const lapsed = await db.update(s.impersonations).set({ status: "expired" })
    .where(and(inArray(s.impersonations.status, ["pending", "approved"]), lte(s.impersonations.validUntil, now))).returning();
  for (const r of lapsed) await log(null, r.schoolId, "impersonation.lapsed", r);
  const over = await db.select({ id: s.impersonations.id }).from(s.impersonations)
    .where(and(eq(s.impersonations.status, "active"), or(lte(s.impersonations.endsAt, now))));
  for (const r of over) await endImpersonation(r.id, "time_up", null);
}
