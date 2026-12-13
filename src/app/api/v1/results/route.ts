import { and, asc, count, eq, inArray, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { ApiError, api, list, page, uuidParam } from "@/lib/api/http";
import { visibleStreamIds } from "@/lib/queries";

/** GET /api/v1/results?termId=&classId=&studentId= — published marks only. Drafts never leave EDUCOM. */
export const GET = api("results:read", async (_req, { ctx, url }) => {
  const q = url.searchParams, p = page(url);
  const termId = uuidParam(q.get("termId"), "termId");
  if (!termId) throw new ApiError(422, "invalid_request", "termId is required.");
  const where: SQL[] = [eq(s.assessments.schoolId, ctx.school.id), eq(s.assessments.termId, termId), eq(s.assessments.status, "published")];
  const classId = uuidParam(q.get("classId"), "classId"), studentId = uuidParam(q.get("studentId"), "studentId");
  if (classId) where.push(eq(s.assessments.streamId, classId));
  if (studentId) where.push(eq(s.assessments.studentId, studentId));
  const visible = await visibleStreamIds(ctx);
  if (visible) where.push(inArray(s.assessments.streamId, visible.length ? visible : ["00000000-0000-0000-0000-000000000000"]));
  const [rows, [{ n }]] = await Promise.all([
    db.select({ a: s.assessments, subject: s.subjects.name, code: s.subjects.code }).from(s.assessments).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
      .where(and(...where)).orderBy(asc(s.assessments.studentId), asc(s.subjects.name)).limit(p.limit).offset(p.offset),
    db.select({ n: count() }).from(s.assessments).where(and(...where)),
  ]);
  const num = (v: string | null) => (v == null ? null : Number(v));
  return list(rows.map(({ a, subject, code }) => ({
    studentId: a.studentId, classId: a.streamId, termId: a.termId, subject: { id: a.subjectId, name: subject, code },
    coursework: num(a.coursework), exam: num(a.exam), total: num(a.total), grade: a.grade,
  })), p, n);
});
