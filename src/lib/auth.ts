import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { newToken, sha256 } from "./password";
import { permsFor, type Perm, type Role } from "./rbac";

const COOKIE = "educom_session";
const TTL_MS = 1000 * 60 * 60 * 12;

export async function createSession(userId: string, schoolId: string | null) {
  const token = newToken();
  await db.insert(s.sessions).values({
    id: sha256(token), userId, activeSchoolId: schoolId, expiresAt: new Date(Date.now() + TTL_MS),
  });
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
  user: { id: string; name: string; email: string; systemRole: (typeof s.users.$inferSelect)["systemRole"] };
  school: typeof s.schools.$inferSelect;
  memberships: (typeof s.memberships.$inferSelect)[];
  allSchools: { id: string; name: string }[];
  perms: Set<Perm>;
  roles: Set<Role>;
};

/** The signed-in user in their active school, or null. Cached per request. */
export const getCtx = cache(async (): Promise<Ctx | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const sid = sha256(token);
  const row = await db
    .select({ session: s.sessions, user: s.users })
    .from(s.sessions)
    .innerJoin(s.users, eq(s.users.id, s.sessions.userId))
    .where(and(eq(s.sessions.id, sid), gt(s.sessions.expiresAt, new Date()), isNull(s.users.deletedAt)))
    .then((r) => r[0]);
  if (!row) return null;

  const all = await db
    .select({ m: s.memberships, school: s.schools })
    .from(s.memberships)
    .innerJoin(s.schools, eq(s.schools.id, s.memberships.schoolId))
    .where(eq(s.memberships.userId, row.user.id));
  const allSchools = [...new Map(all.map((r) => [r.school.id, { id: r.school.id, name: r.school.name }])).values()];
  const schoolId = row.session.activeSchoolId ?? allSchools[0]?.id;
  if (!schoolId) return null;
  const school =
    all.find((r) => r.school.id === schoolId)?.school ??
    (row.user.systemRole ? await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId) }) : undefined);
  if (!school) return null;
  const memberships = all.filter((r) => r.school.id === schoolId).map((r) => r.m);
  return {
    sessionId: sid,
    user: { id: row.user.id, name: row.user.name, email: row.user.email, systemRole: row.user.systemRole },
    school,
    memberships,
    allSchools,
    perms: permsFor(memberships, row.user.systemRole),
    roles: new Set(memberships.map((m) => m.role)),
  };
});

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
  return ctx;
}

/** For pages: like requirePerm, but sends the user to a friendly "no access" page instead of throwing. */
export async function requirePage(...perms: Perm[]): Promise<Ctx> {
  const ctx = await requireCtx();
  if (!perms.some((p) => ctx.perms.has(p))) redirect("/denied");
  return ctx;
}
