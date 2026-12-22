import "server-only";
import { and, count, countDistinct, eq, gte, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { byArea } from "./setup-rules";

/* Usage analytics (C-EDU-070): who uses EDUCOM and which parts, from sign-in sessions and the audit log. Support sign-ins don't count. */

export async function usageOf(schoolId: string, days = 30) {
  const since = new Date(Date.now() - days * 86400_000), week = new Date(Date.now() - 7 * 86400_000);
  const seen = sql`coalesce(${s.sessions.lastSeenAt}, ${s.sessions.updatedAt})`;
  const [roles, active30, active7, actions, daily] = await Promise.all([
    db.select({ role: s.memberships.role, n: countDistinct(s.memberships.userId) }).from(s.memberships).where(eq(s.memberships.schoolId, schoolId)).groupBy(s.memberships.role),
    db.select({ role: s.memberships.role, n: countDistinct(s.memberships.userId) }).from(s.memberships).innerJoin(s.sessions, eq(s.sessions.userId, s.memberships.userId))
      .where(and(eq(s.memberships.schoolId, schoolId), isNull(s.sessions.impersonatedBy), gte(seen, since))).groupBy(s.memberships.role),
    db.select({ role: s.memberships.role, n: countDistinct(s.memberships.userId) }).from(s.memberships).innerJoin(s.sessions, eq(s.sessions.userId, s.memberships.userId))
      .where(and(eq(s.memberships.schoolId, schoolId), isNull(s.sessions.impersonatedBy), gte(seen, week))).groupBy(s.memberships.role),
    db.select({ action: s.auditLogs.action, n: count() }).from(s.auditLogs).where(and(eq(s.auditLogs.schoolId, schoolId), gte(s.auditLogs.createdAt, since))).groupBy(s.auditLogs.action),
    db.select({ day: sql<string>`to_char(${s.auditLogs.createdAt} at time zone 'Africa/Kampala', 'YYYY-MM-DD')`, n: count() }).from(s.auditLogs)
      .where(and(eq(s.auditLogs.schoolId, schoolId), gte(s.auditLogs.createdAt, since))).groupBy(sql`1`).orderBy(sql`1`),
  ]);
  return {
    days,
    roles: roles.map((r) => ({ role: r.role, people: r.n, active7: active7.find((x) => x.role === r.role)?.n ?? 0, active30: active30.find((x) => x.role === r.role)?.n ?? 0 })).sort((a, b) => b.people - a.people),
    areas: byArea(actions.map((a) => ({ action: a.action, n: a.n }))),
    daily: daily.map((d) => ({ day: d.day, n: d.n })),
  };
}
