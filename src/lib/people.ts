import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Role } from "./rbac";
import { RANK } from "./rbac";
import { ageOn } from "./community-rules";

/** Each user's highest role in a school, with their name. */
export async function members(schoolId: string, userIds?: string[]) {
  const rows = await db.select({ userId: s.memberships.userId, role: s.memberships.role, name: s.users.name }).from(s.memberships)
    .innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(userIds ? and(eq(s.memberships.schoolId, schoolId), inArray(s.memberships.userId, userIds.length ? userIds : ["00000000-0000-0000-0000-000000000000"])) : eq(s.memberships.schoolId, schoolId));
  const out = new Map<string, { userId: string; role: Role; name: string }>();
  for (const r of rows) {
    const cur = out.get(r.userId);
    if (!cur || RANK[r.role] > RANK[cur.role]) out.set(r.userId, { userId: r.userId, role: r.role, name: r.name });
  }
  return out;
}

/** Is this user a student under 18 in this school? Used to hide contact details and for safeguarding. */
export async function minorIds(schoolId: string, userIds: string[]) {
  if (!userIds.length) return new Set<string>();
  const st = await db.select({ u: s.students.userId, dob: s.students.dateOfBirth }).from(s.students).where(and(eq(s.students.schoolId, schoolId), inArray(s.students.userId, userIds)));
  return new Set(st.filter((x) => x.u && ageOn(x.dob) < 18).map((x) => x.u!));
}
export const isMinorUser = async (schoolId: string, userId: string) => (await minorIds(schoolId, [userId])).has(userId);
