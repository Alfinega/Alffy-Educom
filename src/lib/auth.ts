import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { headers } from "next/headers";
import { and, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { newToken, sha256 } from "./password";
import { FEATURES, permsFor, rankOf, type Perm, type Role } from "./rbac";
import { activeSanctions, activeSwitches } from "./safety";

const COOKIE = "educom_session";
const TTL_MS = 1000 * 60 * 60 * 12;

export async function clientInfo() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}

export async function createSession(userId: string, schoolId: string | null, opts: { mfaPassed?: boolean; maxSessions?: number } = {}) {
  const token = newToken();
  const { ip, userAgent } = await clientInfo();
  await db.insert(s.sessions).values({
    id: sha256(token), userId, activeSchoolId: schoolId, expiresAt: new Date(Date.now() + TTL_MS),
    mfaPassed: opts.mfaPassed ?? true, ip, userAgent, lastSeenAt: new Date(),
  });
  // Session limit: keep the newest N, end the rest.
  const mine = await db.select({ id: s.sessions.id }).from(s.sessions).where(eq(s.sessions.userId, userId)).orderBy(s.sessions.createdAt);
  const extra = mine.length - (opts.maxSessions ?? 5);
  if (extra > 0) await db.delete(s.sessions).where(inArray(s.sessions.id, mine.slice(0, extra).map((x) => x.id)));
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: TTL_MS / 1000,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(s.sessions).where(eq(s.sessions.id, sha256(token)));
  jar.delete(COOKIE);
}

export type Ctx = {
  sessionId: string;
  user: { id: string; name: string; email: string; systemRole: (typeof s.users.$inferSelect)["systemRole"]; mfaOn: boolean };
  school: typeof s.schools.$inferSelect;
  memberships: (typeof s.memberships.$inferSelect)[];
  allSchools: { id: string; name: string }[];
  perms: Set<Perm>;
  roles: Set<Role>;
  rank: number;
  /** Strike 3 or a frozen school: pages still open, but every change is refused. */
  readOnly: string | null;
  warnings: string[];
  switchedOff: { feature: string; reason: string; platform: boolean }[];
  mustChangePassword: boolean;
  needsMfaSetup: boolean;
};

/** Signed in with a password but the authenticator code is still due. */
export async function getPendingMfa() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const row = await db.select({ session: s.sessions, user: s.users }).from(s.sessions).innerJoin(s.users, eq(s.users.id, s.sessions.userId))
    .where(and(eq(s.sessions.id, sha256(token)), gt(s.sessions.expiresAt, new Date()), eq(s.sessions.mfaPassed, false))).then((r) => r[0]);
  return row ?? null;
}

/** The signed-in user in their active school, or null. Cached per request. */
export const getCtx = cache(async (): Promise<Ctx | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const sid = sha256(token);
  const row = await db
    .select({ session: s.sessions, user: s.users })
    .from(s.sessions)
    .innerJoin(s.users, eq(s.users.id, s.sessions.userId))
    .where(and(eq(s.sessions.id, sid), gt(s.sessions.expiresAt, new Date()), isNull(s.users.deletedAt), eq(s.sessions.mfaPassed, true)))
    .then((r) => r[0]);
  if (!row) return null;

  const sanctions = await activeSanctions(row.user.id);
  if (sanctions.some((x) => x.level >= 4 && !x.schoolId)) return null; // locked platform-wide
  const lockedSchools = new Set(sanctions.filter((x) => x.level >= 4 && x.schoolId).map((x) => x.schoolId));

  const all = (await db
    .select({ m: s.memberships, school: s.schools })
    .from(s.memberships)
    .innerJoin(s.schools, eq(s.schools.id, s.memberships.schoolId))
    .where(eq(s.memberships.userId, row.user.id))).filter((r) => !lockedSchools.has(r.school.id));
  const allSchools = [...new Map(all.map((r) => [r.school.id, { id: r.school.id, name: r.school.name }])).values()];
  const schoolId = row.session.activeSchoolId ?? allSchools[0]?.id;
  if (!schoolId) return null;
  const school =
    all.find((r) => r.school.id === schoolId)?.school ??
    (row.user.systemRole ? await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId) }) : undefined);
  if (!school) return null;
  const memberships = all.filter((r) => r.school.id === schoolId).map((r) => r.m);

  const perms = permsFor(memberships, row.user.systemRole);
  // Custom roles add permissions on top of the built-in role.
  if (memberships.length) {
    const extra = await db.select({ perms: s.customRoles.perms }).from(s.membershipRoles).innerJoin(s.customRoles, eq(s.customRoles.id, s.membershipRoles.roleId))
      .where(inArray(s.membershipRoles.membershipId, memberships.map((m) => m.id)));
    extra.flatMap((x) => x.perms).forEach((p) => perms.add(p as Perm));
  }
  // Kill switches (levels 2–3) and strikes (1–3) for this school.
  const switches = await activeSwitches(school.id);
  const here = sanctions.filter((x) => !x.schoolId || x.schoolId === school.id);
  const off = switches.filter((k) => k.feature !== "*");
  for (const k of off) FEATURES[k.feature]?.perms.forEach((p) => perms.delete(p));
  for (const x of here.filter((x) => x.level === 2)) x.features.forEach((f) => FEATURES[f]?.perms.forEach((p) => perms.delete(p)));
  const frozen = switches.find((k) => k.feature === "*" && k.schoolId === school.id);
  const suspended = here.find((x) => x.level === 3);
  const readOnly = suspended ? `Your account is suspended (read-only): ${suspended.reason}` : frozen && !row.user.systemRole ? `This school is frozen (read-only): ${frozen.reason}` : null;

  const mfaRoles = school.settings.security?.mfaRoles ?? [];
  const needsMfaSetup = !row.user.mfaEnabledAt && (row.user.mfaRequired || row.user.systemRole === "system_master" || row.user.systemRole === "system_admin" || memberships.some((m) => (mfaRoles as string[]).includes(m.role)));

  if (!row.session.lastSeenAt || Date.now() - row.session.lastSeenAt.getTime() > 5 * 60_000) {
    await db.update(s.sessions).set({ lastSeenAt: new Date() }).where(eq(s.sessions.id, sid));
  }
  return {
    sessionId: sid,
    user: { id: row.user.id, name: row.user.name, email: row.user.email, systemRole: row.user.systemRole, mfaOn: !!row.user.mfaEnabledAt },
    school,
    memberships,
    allSchools,
    perms,
    roles: new Set(memberships.map((m) => m.role)),
    rank: rankOf(memberships, row.user.systemRole),
    readOnly,
    warnings: [...here.filter((x) => x.level === 1).map((x) => `Warning: ${x.reason}`), ...here.filter((x) => x.level === 2).map((x) => `Restricted until ${x.expiresAt?.toLocaleDateString("en-GB") ?? "further notice"}: ${x.features.map((f) => FEATURES[f]?.label ?? f).join(", ")}. ${x.reason}`)],
    switchedOff: off.map((k) => ({ feature: FEATURES[k.feature]?.label ?? k.feature, reason: k.reason, platform: !k.schoolId })),
    mustChangePassword: row.user.mustChangePassword,
    needsMfaSetup,
  };
});

/** End every session of a user, optionally keeping one. */
export async function endSessions(userId: string, keep?: string) {
  await db.delete(s.sessions).where(and(eq(s.sessions.userId, userId), keep ? ne(s.sessions.id, keep) : undefined));
}

export async function requireCtx(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  return ctx;
}

export class Forbidden extends Error {
  constructor(msg = "You don't have permission to do that.") {
    super(msg);
  }
}

/** Use in every server action and page: checks sign-in and at least one permission in the active school. */
export async function requirePerm(...perms: Perm[]): Promise<Ctx> {
  const ctx = await requireCtx();
  if (!perms.some((p) => ctx.perms.has(p))) throw new Forbidden();
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  return ctx;
}

/** For pages: like requirePerm, but sends the user to a friendly "no access" page instead of throwing. */
export async function requirePage(...perms: Perm[]): Promise<Ctx> {
  const ctx = await requireCtx();
  if (!perms.some((p) => ctx.perms.has(p))) redirect("/denied");
  return ctx;
}

/** For actions any signed-in user may take (no specific permission), still refused while read-only. */
export async function requireWrite(): Promise<Ctx> {
  const ctx = await requireCtx();
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  return ctx;
}
