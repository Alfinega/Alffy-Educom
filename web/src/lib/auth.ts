import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { AsyncLocalStorage } from "node:async_hooks";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { auth } from "./better-auth";
import { FEATURES, permsFor, rankOf, type Perm, type Role } from "./rbac";
import { activeSanctions, activeSwitches } from "./safety";
import { effectiveStatus, SUPPORT_SESSION_REFUSAL } from "./impersonation-rules";
import { BREAK_GLASS_SESSION_MIN, breakGlassOpen, penaltyEffect } from "./safety-net-rules";
import { schoolPenaltiesOf } from "./safety-net";
import { endImpersonation } from "./impersonation";
import { billingReadOnly, planModulesOff } from "./billing";

/* Sign-in, sessions and two-step codes are Better Auth's (see better-auth.ts). This file turns a Better Auth
   session (or a developer API key) into EDUCOM's context: active school, roles, permissions, strikes, kill switches. */

export async function clientInfo() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}

export async function destroySession() {
  await auth.api.signOut({ headers: await headers() }).catch(() => null);
}

/** Signed in with a password but the authenticator code is still due (Better Auth's two-factor cookie is set). */
export async function hasPendingTwoFactor() {
  return (await cookies()).getAll().some((c) => c.name.endsWith("educom.two_factor"));
}

export type Ctx = {
  sessionId: string;
  user: { id: string; name: string; email: string; systemRole: (typeof s.users.$inferSelect)["systemRole"]; systemFunction: string | null; mfaOn: boolean };
  school: typeof s.schools.$inferSelect;
  memberships: (typeof s.memberships.$inferSelect)[];
  allSchools: { id: string; name: string }[];
  perms: Set<Perm>;
  roles: Set<Role>;
  rank: number;
  /** Strike 3 or a frozen school: pages still open, but every change is refused. */
  readOnly: string | null;
  warnings: string[];
  switchedOff: { feature: string; reason: string; platform: boolean; region: string | null }[];
  /** Module keys (FEATURES) the school's plan leaves out. Empty for EDUCOM staff and plans that include everything. */
  planOff: string[];
  mustChangePassword: boolean;
  needsMfaSetup: boolean;
  /** Set when EDUCOM staff are signed in as this user (support sign-in). Everything they do is logged with their id. */
  impersonation: { id: string; by: { id: string; name: string }; endsAt: Date; reason: string } | null;
};

/**
 * A developer API call runs as the person who made its key (D-EDU-104): the API sets that context here after
 * checking the key, so the same checks and code the screens use apply to the API too. Never set from a page.
 */
const apiCaller = new AsyncLocalStorage<Ctx>();
export function runAsApiKey<T>(ctx: Ctx, fn: () => Promise<T>): Promise<T> {
  if (ctx.sessionId !== "") throw new Error("runAsApiKey is for API key contexts only");
  return apiCaller.run(ctx, fn);
}
export const inApiCall = () => !!apiCaller.getStore();

/** The signed-in user in their active school, or null. Cached per request. */
export const getCtx = cache(async (): Promise<Ctx | null> => {
  const viaKey = apiCaller.getStore();
  if (viaKey) return viaKey;
  // Build the cookie header from cookies(), not the raw request: after a server action that rotates the
  // session (password change, two-step on/off), cookies() already holds the new token for this render.
  const h = new Headers(await headers());
  h.set("cookie", (await cookies()).getAll().map((c) => `${c.name}=${encodeURIComponent(c.value)}`).join("; "));
  const found = await auth.api.getSession({ headers: h }).catch(() => null);
  if (!found) return null;
  const session = await db.query.sessions.findFirst({ where: eq(s.sessions.id, found.session.id) });
  if (!session) return null;
  // A break-glass session ends an hour after sign-in, or as soon as the window closes, whatever Better Auth's refresh says (C-EDU-055).
  const glass = await db.query.users.findFirst({ where: eq(s.users.id, session.userId), columns: { breakGlass: true } });
  if (glass?.breakGlass && (Date.now() - session.createdAt.getTime() > BREAK_GLASS_SESSION_MIN * 60_000 || !breakGlassOpen(process.env.BREAK_GLASS_UNTIL))) {
    await db.delete(s.sessions).where(eq(s.sessions.id, session.id));
    return null;
  }
  let impersonation: Ctx["impersonation"] = null;
  if (session.impersonationId) {
    // A support session lives only as long as its approved request: time up or ended by an admin ends it here.
    const r = await db.query.impersonations.findFirst({ where: eq(s.impersonations.id, session.impersonationId) });
    if (!r || effectiveStatus(r) !== "active" || !session.impersonatedBy) {
      if (r?.status === "active") await endImpersonation(r.id, "time_up", null);
      await db.delete(s.sessions).where(eq(s.sessions.id, session.id));
      return null;
    }
    const by = await db.query.users.findFirst({ where: eq(s.users.id, session.impersonatedBy) });
    impersonation = { id: r.id, by: { id: session.impersonatedBy, name: by?.name ?? "EDUCOM staff" }, endsAt: r.endsAt!, reason: r.reason };
  }
  const built = await buildCtx(session.userId, session.activeSchoolId, session.id);
  const ctx = built && { ...built, impersonation };
  if (ctx && (!session.lastSeenAt || Date.now() - session.lastSeenAt.getTime() > 5 * 60_000)) {
    await db.update(s.sessions).set({ lastSeenAt: new Date() }).where(eq(s.sessions.id, session.id));
  }
  return ctx;
});

/**
 * EDUCOM context for a user acting in a school. Used for browser sessions and for developer API keys,
 * so both obey the same roles, strikes and kill switches. sessionId is "" for API keys.
 */
export async function buildCtx(userId: string, activeSchoolId: string | null, sessionId: string): Promise<Ctx | null> {
  const user = await db.query.users.findFirst({ where: and(eq(s.users.id, userId), isNull(s.users.deletedAt)) });
  if (!user) return null;
  const row = { user };
  const sanctions = await activeSanctions(row.user.id);
  if (sanctions.some((x) => x.level >= 4 && !x.schoolId)) return null; // locked platform-wide
  const lockedSchools = new Set(sanctions.filter((x) => x.level >= 4 && x.schoolId).map((x) => x.schoolId));

  const all = (await db
    .select({ m: s.memberships, school: s.schools })
    .from(s.memberships)
    .innerJoin(s.schools, eq(s.schools.id, s.memberships.schoolId))
    .where(eq(s.memberships.userId, row.user.id))).filter((r) => !lockedSchools.has(r.school.id));
  // EDUCOM staff (System roles) can open any school; everyone else only their own.
  const allSchools = row.user.systemRole
    ? await db.select({ id: s.schools.id, name: s.schools.name }).from(s.schools).orderBy(s.schools.name)
    : [...new Map(all.map((r) => [r.school.id, { id: r.school.id, name: r.school.name }])).values()];
  const schoolId = activeSchoolId ?? allSchools[0]?.id;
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
  // Modules the school's plan doesn't include (C-EDU-032). EDUCOM staff keep them, so they can help the school.
  const planOff = row.user.systemRole ? [] : await planModulesOff(school.id);
  for (const f of planOff) FEATURES[f]?.perms.forEach((p) => perms.delete(p));
  // The school penalty ladder (C-EDU-055): level 2 restricts features, 3 and up is read-only, 4 and 5 keep out everyone but the school's admins.
  const pen = row.user.systemRole ? null : penaltyEffect(await schoolPenaltiesOf(school.id));
  if (pen) for (const f of pen.featuresOff) FEATURES[f]?.perms.forEach((p) => perms.delete(p));
  if (pen?.adminsOnly && !memberships.some((m) => m.role === "institution_admin")) return null;
  // A frozen school, region (level 1) or platform (level 0) is read-only. EDUCOM staff stay able to act, so they can lift it.
  const frozen = switches.find((k) => k.feature === "*");
  const suspended = here.find((x) => x.level === 3);
  const unpaid = !row.user.systemRole ? await billingReadOnly(school.id) : null;
  const readOnly = pen?.readOnly ? pen.readOnly : unpaid ? unpaid : suspended ? `Your account is suspended (read-only): ${suspended.reason}` : frozen && !row.user.systemRole ? `${frozen.schoolId ? "This school" : frozen.region ? `EDUCOM in ${frozen.region}` : "EDUCOM"} is frozen (read-only): ${frozen.reason}` : null;

  const mfaRoles = school.settings.security?.mfaRoles ?? [];
  const needsMfaSetup = !row.user.twoFactorEnabled && (row.user.mfaRequired || row.user.systemRole === "system_master" || row.user.systemRole === "system_admin" || memberships.some((m) => (mfaRoles as string[]).includes(m.role)));

  return {
    sessionId,
    user: { id: row.user.id, name: row.user.name, email: row.user.email, systemRole: row.user.systemRole, systemFunction: row.user.systemFunction, mfaOn: !!row.user.twoFactorEnabled },
    school,
    memberships,
    allSchools,
    perms,
    roles: new Set(memberships.map((m) => m.role)),
    rank: rankOf(memberships, row.user.systemRole),
    readOnly,
    warnings: [...here.filter((x) => x.level === 1).map((x) => `Warning: ${x.reason}`), ...here.filter((x) => x.level === 2).map((x) => `Restricted until ${x.expiresAt?.toLocaleDateString("en-GB") ?? "further notice"}: ${x.features.map((f) => FEATURES[f]?.label ?? f).join(", ")}. ${x.reason}`)],
    switchedOff: off.map((k) => ({ feature: FEATURES[k.feature]?.label ?? k.feature, reason: k.reason, platform: !k.schoolId, region: k.region })),
    planOff,
    mustChangePassword: row.user.mustChangePassword,
    needsMfaSetup,
    impersonation: null,
  };
}

/** End every session of a user, optionally keeping one. */
export async function endSessions(userId: string, keep?: string) {
  await db.delete(s.sessions).where(and(eq(s.sessions.userId, userId), keep ? ne(s.sessions.id, keep) : undefined));
}

export async function requireCtx(): Promise<Ctx> {
  const ctx = await getCtx();
  // Still holding a session cookie that no longer works: it ran out, was signed out elsewhere, or a support session ended.
  if (!ctx) redirect((await cookies()).getAll().some((c) => c.name.endsWith("educom.session_token")) ? "/login?ended=1" : "/login");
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

/** For pages of a module the school's plan may leave out (C-EDU-032): sends people to the "no access" page, which says why. */
export function requireModule(ctx: Ctx, module: string) {
  if (ctx.planOff.includes(module)) redirect(`/denied?module=${encodeURIComponent(module)}`);
}

/** Refuses changes to passwords, passkeys, two-step sign-in, sessions, email and API keys while EDUCOM staff are signed in as someone. */
export function refuseInSupportSession(ctx: Ctx) {
  if (ctx.impersonation) throw new Forbidden(SUPPORT_SESSION_REFUSAL);
}

/** For actions any signed-in user may take (no specific permission), still refused while read-only. */
export async function requireWrite(): Promise<Ctx> {
  const ctx = await requireCtx();
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  return ctx;
}
