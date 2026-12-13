import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { weightedAverage, gpa, rank, round1, type SubjectScore } from "./grading";
import type { GradeBand } from "@/db/schema";

/**
 * Published results for a stream, per student. Pass several term ids to average each subject across terms
 * (used for end-of-year promotion).
 */
export async function classResults(schoolId: string, streamId: string, termIds: string[], yearId: string, scale: GradeBand[]) {
  const students = await db
    .select({ id: s.students.id, firstName: s.students.firstName, lastName: s.students.lastName, studentNo: s.students.studentNo })
    .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.streamId, streamId), eq(s.enrolments.yearId, yearId), eq(s.enrolments.schoolId, schoolId)))
    .orderBy(asc(s.students.lastName));
  const marks = termIds.length && students.length
    ? await db.select({ a: s.assessments, sub: s.subjects }).from(s.assessments).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
        .where(and(inArray(s.assessments.termId, termIds), inArray(s.assessments.studentId, students.map((x) => x.id)), eq(s.assessments.status, "published")))
    : [];
  const rows = students.map((st) => {
    const mine = marks.filter((m) => m.a.studentId === st.id && m.a.total != null);
    const bySubject = new Map<string, { sub: typeof s.subjects.$inferSelect; totals: number[] }>();
    for (const m of mine) {
      const e = bySubject.get(m.sub.id) ?? { sub: m.sub, totals: [] };
      e.totals.push(Number(m.a.total));
      bySubject.set(m.sub.id, e);
    }
    const scores: (SubjectScore & { code: string })[] = [...bySubject.values()].map(({ sub, totals }) => ({
      subjectName: sub.name, code: sub.code, category: sub.category, weight: Number(sub.weight),
      total: round1(totals.reduce((a, b) => a + b, 0) / totals.length),
    }));
    return { student: st, name: `${st.firstName} ${st.lastName}`, scores, average: weightedAverage(scores), gpa: gpa(scores, scale) };
  });
  return rank(rows);
}
