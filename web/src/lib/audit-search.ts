import "server-only";
import { and, asc, desc, eq, gte, isNull, like, lt, sql, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { AUDIT_PAGE_SIZE, likeText, type AuditFilter } from "./audit-filter";

/** Rows of one school's audit log that match the filter, newest first (C-EDU-037). */
export function auditWhere(schoolId: string, f: AuditFilter): SQL {
  const w: SQL[] = [eq(s.auditLogs.schoolId, schoolId)];
  if (f.user === "system") w.push(isNull(s.auditLogs.userId));
  else if (f.user) w.push(eq(s.auditLogs.userId, f.user));
  if (f.action) w.push(f.action.endsWith(".") ? like(s.auditLogs.action, `${f.action.replace(/[\\%_]/g, (c) => `\\${c}`)}%`) : eq(s.auditLogs.action, f.action));
  if (f.entity) w.push(eq(s.auditLogs.entity, f.entity));
  if (f.entityId) w.push(eq(s.auditLogs.entityId, f.entityId));
  if (f.q) w.push(sql`(${s.auditLogs.meta}::text ILIKE ${likeText(f.q)} OR ${s.auditLogs.entityId} ILIKE ${likeText(f.q)} OR ${s.auditLogs.ip} ILIKE ${likeText(f.q)})`);
  if (f.from) w.push(gte(s.auditLogs.createdAt, f.from));
  if (f.to) w.push(lt(s.auditLogs.createdAt, f.to));
  return and(...w)!;
}

export async function searchAudit(schoolId: string, f: AuditFilter, limit = AUDIT_PAGE_SIZE) {
  const where = auditWhere(schoolId, f);
  const [rows, [{ n }]] = await Promise.all([
    db.select({ a: s.auditLogs, name: s.users.name, email: s.users.email }).from(s.auditLogs).leftJoin(s.users, eq(s.users.id, s.auditLogs.userId))
      .where(where).orderBy(desc(s.auditLogs.createdAt), desc(s.auditLogs.id)).limit(limit).offset((f.page - 1) * limit),
    db.select({ n: sql<number>`count(*)::int` }).from(s.auditLogs).where(where),
  ]);
  return { rows, total: n };
}

/** The people, actions and entities that appear in a school's log, for the filter menus. */
export async function auditChoices(schoolId: string) {
  const [people, actions, entities] = await Promise.all([
    db.selectDistinct({ id: s.users.id, name: s.users.name }).from(s.auditLogs).innerJoin(s.users, eq(s.users.id, s.auditLogs.userId))
      .where(eq(s.auditLogs.schoolId, schoolId)).orderBy(asc(s.users.name)).limit(500),
    db.selectDistinct({ action: s.auditLogs.action }).from(s.auditLogs).where(eq(s.auditLogs.schoolId, schoolId)).orderBy(asc(s.auditLogs.action)).limit(500),
    db.selectDistinct({ entity: s.auditLogs.entity }).from(s.auditLogs).where(eq(s.auditLogs.schoolId, schoolId)).orderBy(asc(s.auditLogs.entity)).limit(200),
  ]);
  const actionList = actions.map((a) => a.action);
  const areas = [...new Set(actionList.map((a) => a.split(".")[0]))].map((g) => `${g}.`);
  return { people, actions: actionList, areas, entities: entities.map((e) => e.entity) };
}
