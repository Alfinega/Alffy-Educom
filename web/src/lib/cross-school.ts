import "server-only";
import { and, eq, gt, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { audit } from "./audit";
import { notifyMany } from "./notify-events";

/**
 * Alerts on attempts to reach another school's data (C-EDU-033, spec 6.2). Scoping already blocks the access; this records
 * it and tells EDUCOM's System Masters and Admins. Call it where a lookup by id came back empty for the person's school.
 * Returns true when the id belongs to a different school. EDUCOM staff are not reported (they open any school).
 * One notice per person an hour, so a script hammering ids doesn't flood the inbox; every attempt is still audited.
 */
export async function reportCrossSchool(ctx: Ctx, kind: "student", id: string, via: string): Promise<boolean> {
  if (ctx.user.systemRole) return false;
  try {
    const [row] = await db.select({ schoolId: s.students.schoolId }).from(s.students).where(and(eq(s.students.id, id), ne(s.students.schoolId, ctx.school.id)));
    if (!row) return false;
    await audit(ctx, "security.cross_school", kind, id, { via, otherSchool: row.schoolId });
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.auditLogs)
      .where(and(eq(s.auditLogs.userId, ctx.user.id), eq(s.auditLogs.action, "security.cross_school"), gt(s.auditLogs.createdAt, new Date(Date.now() - 3_600_000))));
    if (n <= 1) {
      const staff = (await db.select({ id: s.users.id }).from(s.users).where(and(isNotNull(s.users.systemRole), inArray(s.users.systemRole, ["system_master", "system_admin"])))).map((u) => u.id);
      await notifyMany(staff, {
        kind: "security", title: `Cross-school access attempt: ${ctx.user.name}`,
        body: `${ctx.user.name} (${ctx.school.name}) tried to open a ${kind} record of another school through ${via}. It was blocked.`, href: "/audit",
      });
    }
    return true;
  } catch (e) {
    console.error("cross-school report failed", e);
    return false;
  }
}
