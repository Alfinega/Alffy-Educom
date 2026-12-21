import "server-only";
import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { isExamYear } from "./curriculum";
import { subjectOffered } from "./onboarding-plan";

/* UNEB candidates of a school (C-EDU-024): the learners of an S4 class in a year and the subjects each one sits. */

/** The exam-year (S4) classes of a school that follow the Lower Secondary Curriculum. */
export async function examYearStreams<T extends { levelId: string; curriculum: string | null; stage: string }>(schoolId: string, streams: T[]): Promise<T[]> {
  const oLevels = await db.select({ id: s.levels.id, sortOrder: s.levels.sortOrder }).from(s.levels).where(and(eq(s.levels.schoolId, schoolId), eq(s.levels.stage, "lower_secondary")));
  return streams.filter((x) => x.curriculum === "lsc" && isExamYear(x.levelId, oLevels));
}

export type Candidate = { id: string; name: string; no: string; indexNo: string | null; takes: Set<string> };

/**
 * Learners enrolled in the class that year (withdrawn ones left out), with the subjects each sits: every subject
 * compulsory in S3 and S4, plus the electives they chose. Columns are those subjects, compulsory ones first.
 */
export async function unebClass(schoolId: string, streamId: string, yearId: string) {
  const [learners, subjects] = await Promise.all([
    db.select({ id: s.students.id, first: s.students.firstName, last: s.students.lastName, no: s.students.studentNo, indexNo: s.students.unebIndexNo })
      .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
      .where(and(eq(s.enrolments.schoolId, schoolId), eq(s.enrolments.streamId, streamId), eq(s.enrolments.yearId, yearId), ne(s.enrolments.status, "withdrawn"), isNull(s.students.deletedAt)))
      .orderBy(asc(s.students.lastName), asc(s.students.firstName)),
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, schoolId)).orderBy(asc(s.subjects.name)),
  ]);
  const offered = subjects.filter((x) => subjectOffered(x.stages));
  const compulsory = offered.filter((x) => x.lscCompulsoryUpper);
  const picks = learners.length
    ? await db.select().from(s.studentElectives).where(inArray(s.studentElectives.studentId, learners.map((l) => l.id)))
    : [];
  const electiveIds = new Set(picks.map((p) => p.subjectId));
  const electives = offered.filter((x) => !x.lscCompulsoryUpper && electiveIds.has(x.id));
  const chosen = Map.groupBy(picks, (p) => p.studentId);
  const candidates: Candidate[] = learners.map((l) => ({
    id: l.id, name: `${l.last}, ${l.first}`, no: l.no, indexNo: l.indexNo,
    takes: new Set([...compulsory.map((x) => x.id), ...(chosen.get(l.id) ?? []).map((p) => p.subjectId).filter((id) => electiveIds.has(id))]),
  }));
  const existing = learners.length
    ? await db.select().from(s.unebResults).where(and(eq(s.unebResults.yearId, yearId), inArray(s.unebResults.studentId, learners.map((l) => l.id))))
    : [];
  return { candidates, columns: [...compulsory, ...electives], existing: new Map(existing.map((r) => [r.studentId, r])) };
}
