import "server-only";
import { and, asc, count, eq, ilike, inArray, isNull, or, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "../auth";
import { activeYear, visibleStreamIds } from "../queries";

const STATUSES: string[] = s.studentStatus.enumValues;

/** Students this key's owner may see, with their class in the active year. */
export async function listStudents(ctx: Ctx, f: { status?: string; classId?: string; q?: string; ids?: string[] }, p: { limit: number; offset: number }) {
  const year = await activeYear(ctx.school.id);
  const visible = await visibleStreamIds(ctx);
  const where: SQL[] = [eq(s.students.schoolId, ctx.school.id), isNull(s.students.deletedAt)];
  if (f.status && STATUSES.includes(f.status)) where.push(eq(s.students.status, f.status as typeof s.students.$inferSelect.status));
  if (f.q) where.push(or(ilike(s.students.firstName, `%${f.q}%`), ilike(s.students.lastName, `%${f.q}%`), ilike(s.students.studentNo, `%${f.q}%`))!);
  if (f.ids) where.push(inArray(s.students.id, f.ids.length ? f.ids : ["00000000-0000-0000-0000-000000000000"]));
  const streams = f.classId ? (visible ? visible.filter((x) => x === f.classId) : [f.classId]) : visible;
  if (streams) {
    if (!year || !streams.length) return { rows: [], total: 0 };
    where.push(inArray(s.enrolments.streamId, streams));
  }
  const join = and(eq(s.enrolments.studentId, s.students.id), eq(s.enrolments.yearId, year?.id ?? "00000000-0000-0000-0000-000000000000"));
  const base = () => db.select({ st: s.students, streamId: s.enrolments.streamId, stream: s.streams.name, level: s.levels.name }).from(s.students)
    .leftJoin(s.enrolments, join).leftJoin(s.streams, eq(s.streams.id, s.enrolments.streamId)).leftJoin(s.levels, eq(s.levels.id, s.streams.levelId));
  const [rows, [{ n }]] = await Promise.all([
    base().where(and(...where)).orderBy(asc(s.students.lastName), asc(s.students.firstName)).limit(p.limit).offset(p.offset),
    db.select({ n: count() }).from(s.students).leftJoin(s.enrolments, join).where(and(...where)),
  ]);
  return {
    total: n,
    rows: rows.map((r) => ({
      id: r.st.id, studentNo: r.st.studentNo, admissionNo: r.st.admissionNo, firstName: r.st.firstName, lastName: r.st.lastName, otherNames: r.st.otherNames,
      gender: r.st.gender, dateOfBirth: r.st.dateOfBirth, nationality: r.st.nationality, status: r.st.status, studentType: r.st.studentType, house: r.st.house,
      class: r.streamId ? { id: r.streamId, name: `${r.level} ${r.stream}` } : null, createdAt: r.st.createdAt,
    })),
  };
}
