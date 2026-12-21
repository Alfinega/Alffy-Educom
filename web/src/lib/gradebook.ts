import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { electiveLevels } from "./curriculum";
import { takesSubject } from "./lsc-scores";

/** S3 and S4 of a school: the last two O-Level levels. */
export async function upperLevelIds(schoolId: string): Promise<Set<string>> {
  const o = await db.select({ id: s.levels.id, sortOrder: s.levels.sortOrder }).from(s.levels).where(and(eq(s.levels.schoolId, schoolId), eq(s.levels.stage, "lower_secondary")));
  return new Set(electiveLevels(o).map((l) => l.id));
}

/** Learners enrolled in a stream in a year who take the subject (an S3–S4 elective only if they chose it). */
export async function learnersTaking(schoolId: string, streamId: string, yearId: string, levelId: string, subject: typeof s.subjects.$inferSelect) {
  const rows = await db.select({ id: s.students.id, first: s.students.firstName, last: s.students.lastName, no: s.students.studentNo })
    .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.streamId, streamId), eq(s.enrolments.yearId, yearId), eq(s.enrolments.schoolId, schoolId), isNull(s.students.deletedAt)))
    .orderBy(asc(s.students.lastName), asc(s.students.firstName));
  const upper = (await upperLevelIds(schoolId)).has(levelId);
  if (!upper || subject.lscCompulsoryUpper || !subject.lscElectiveGroup || !rows.length) return rows;
  const picks = await db.select({ studentId: s.studentElectives.studentId }).from(s.studentElectives)
    .where(and(eq(s.studentElectives.subjectId, subject.id), inArray(s.studentElectives.studentId, rows.map((r) => r.id))));
  const chose = new Set(picks.map((p) => p.studentId));
  return rows.filter((r) => takesSubject(subject, true, chose.has(r.id) ? new Set([subject.id]) : undefined));
}

/** The sheet for a term, stream and subject, with its scores and notes. */
export async function loadSheet(termId: string, streamId: string, subjectId: string) {
  const sheet = await db.query.lscSheets.findFirst({ where: and(eq(s.lscSheets.termId, termId), eq(s.lscSheets.streamId, streamId), eq(s.lscSheets.subjectId, subjectId)) });
  if (!sheet) return { sheet: null, scores: [], notes: [] };
  const [scores, notes] = await Promise.all([
    db.select().from(s.competencyScores).where(eq(s.competencyScores.sheetId, sheet.id)),
    db.select().from(s.lscSubjectNotes).where(eq(s.lscSubjectNotes.sheetId, sheet.id)),
  ]);
  return { sheet, scores, notes };
}
