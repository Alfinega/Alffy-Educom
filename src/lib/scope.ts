import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";

const isAdmin = (ctx: Ctx) =>
  ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin" || ctx.roles.has("institution_admin");
const hodDepartments = (ctx: Ctx) => ctx.memberships.filter((m) => m.role === "hod" && m.department).map((m) => m.department!);

/** Grade entry: Institution Admin (any), HOD (own department's subjects), Staff (assigned stream + subject). */
export async function canEnterGrades(ctx: Ctx, streamId: string, subjectId: string): Promise<boolean> {
  if (isAdmin(ctx)) return true;
  const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, subjectId), eq(s.subjects.schoolId, ctx.school.id)) });
  if (!subject) return false;
  if (hodDepartments(ctx).includes(subject.department)) return true;
  const ids = ctx.memberships.filter((m) => m.role === "staff" || m.role === "hod").map((m) => m.id);
  if (!ids.length) return false;
  const a = await db.select().from(s.teachingAssignments).where(and(
    inArray(s.teachingAssignments.membershipId, ids), eq(s.teachingAssignments.streamId, streamId), eq(s.teachingAssignments.subjectId, subjectId),
  ));
  return a.length > 0;
}

/** Publishing and post-publish corrections (decision 11): HOD of the subject's department and above. */
export async function canApproveGrades(ctx: Ctx, subjectId: string): Promise<boolean> {
  if (isAdmin(ctx)) return true;
  const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, subjectId), eq(s.subjects.schoolId, ctx.school.id)) });
  return !!subject && hodDepartments(ctx).includes(subject.department);
}

/** The (stream, subject) pairs a user may grade, for building pickers. null = everything. */
export async function gradableScope(ctx: Ctx): Promise<{ departments: string[]; pairs: { streamId: string; subjectId: string }[] } | null> {
  if (isAdmin(ctx)) return null;
  const ids = ctx.memberships.filter((m) => m.role === "staff" || m.role === "hod").map((m) => m.id);
  const pairs = ids.length
    ? await db.select({ streamId: s.teachingAssignments.streamId, subjectId: s.teachingAssignments.subjectId }).from(s.teachingAssignments).where(inArray(s.teachingAssignments.membershipId, ids))
    : [];
  return { departments: hodDepartments(ctx), pairs };
}
