import "server-only";
import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { electiveLevels, isExamYear } from "./curriculum";
import { packRows, unebSettings, type PackProject, type UnebSettings } from "./uneb-pack";
import { subjectOffered } from "./onboarding-plan";

/* UNEB candidates of a school (C-EDU-024): the learners of an S4 class in a year and the subjects each one sits. */

/** The exam-year (S4) classes of a school that follow the Lower Secondary Curriculum. */
export async function examYearStreams<T extends { levelId: string; curriculum: string | null; stage: string }>(schoolId: string, streams: T[]): Promise<T[]> {
  const oLevels = await db.select({ id: s.levels.id, sortOrder: s.levels.sortOrder }).from(s.levels).where(and(eq(s.levels.schoolId, schoolId), eq(s.levels.stage, "lower_secondary")));
  return streams.filter((x) => x.curriculum === "lsc" && isExamYear(x.levelId, oLevels));
}

/** The S3 and S4 classes of a school on the Lower Secondary Curriculum, each marked as exam year (S4) or not. */
export async function upperStreams<T extends { levelId: string; curriculum: string | null }>(schoolId: string, streams: T[]): Promise<(T & { examYear: boolean })[]> {
  const oLevels = await db.select({ id: s.levels.id, sortOrder: s.levels.sortOrder }).from(s.levels).where(and(eq(s.levels.schoolId, schoolId), eq(s.levels.stage, "lower_secondary")));
  const upper = new Set(electiveLevels(oLevels).map((l) => l.id));
  return streams.filter((x) => x.curriculum === "lsc" && upper.has(x.levelId)).map((x) => ({ ...x, examYear: isExamYear(x.levelId, oLevels) }));
}

export type Candidate = { id: string; name: string; no: string; indexNo: string | null; lin: string | null; takes: Set<string> };

/**
 * Learners enrolled in the class that year (withdrawn ones left out), with the subjects each sits: every subject
 * compulsory in S3 and S4, plus the electives they chose. Columns are those subjects, compulsory ones first.
 */
export async function unebClass(schoolId: string, streamId: string, yearId: string) {
  const [learners, subjects] = await Promise.all([
    db.select({ id: s.students.id, first: s.students.firstName, last: s.students.lastName, no: s.students.studentNo, indexNo: s.students.unebIndexNo, lin: s.students.lin })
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
    id: l.id, name: `${l.last}, ${l.first}`, no: l.no, indexNo: l.indexNo, lin: l.lin,
    takes: new Set([...compulsory.map((x) => x.id), ...(chosen.get(l.id) ?? []).map((p) => p.subjectId).filter((id) => electiveIds.has(id))]),
  }));
  const existing = learners.length
    ? await db.select().from(s.unebResults).where(and(eq(s.unebResults.yearId, yearId), inArray(s.unebResults.studentId, learners.map((l) => l.id))))
    : [];
  return { candidates, columns: [...compulsory, ...electives], existing: new Map(existing.map((r) => [r.studentId, r])) };
}

/** The class's open "sent to UNEB" mark for a year, if any. */
export async function openSubmission(streamId: string, yearId: string) {
  return db.query.unebSubmissions.findFirst({ where: and(eq(s.unebSubmissions.streamId, streamId), eq(s.unebSubmissions.yearId, yearId), isNull(s.unebSubmissions.unlockedAt)) });
}

/** Is this class's term locked because its scores were marked as sent to UNEB? Returns the mark when it is. */
export async function lockFor(streamId: string, yearId: string, termNumber: number) {
  const sub = await openSubmission(streamId, yearId);
  return sub && sub.terms.includes(termNumber) ? sub : null;
}

/** Everything in the UNEB pack for an S3 or S4 class and year: candidates, subjects, counted terms and their scores. */
export async function unebPack(schoolId: string, stream: { id: string; examYear: boolean }, yearId: string, settings: Partial<UnebSettings> | undefined) {
  const cfg = unebSettings(settings);
  const terms = stream.examYear ? cfg.termsS4 : cfg.termsS3;
  const [{ candidates, columns }, yearTerms] = await Promise.all([
    unebClass(schoolId, stream.id, yearId),
    db.select({ id: s.terms.id, number: s.terms.number }).from(s.terms).where(and(eq(s.terms.schoolId, schoolId), eq(s.terms.yearId, yearId))),
  ]);
  const counted = yearTerms.filter((t) => terms.includes(t.number));
  const sheets = counted.length ? await db.select({ id: s.lscSheets.id, subjectId: s.lscSheets.subjectId, termId: s.lscSheets.termId })
    .from(s.lscSheets).where(and(eq(s.lscSheets.streamId, stream.id), eq(s.lscSheets.status, "published"), inArray(s.lscSheets.termId, counted.map((t) => t.id)))) : [];
  const termNo = new Map(counted.map((t) => [t.id, t.number]));
  const sheetInfo = new Map(sheets.map((x) => [x.id, { subjectId: x.subjectId, term: termNo.get(x.termId)! }]));
  const ids = candidates.map((c) => c.id);
  const [scores, projects] = await Promise.all([
    sheets.length && ids.length ? db.select({ sheetId: s.competencyScores.sheetId, studentId: s.competencyScores.studentId, score: s.competencyScores.score })
      .from(s.competencyScores).where(and(inArray(s.competencyScores.sheetId, sheets.map((x) => x.id)), inArray(s.competencyScores.studentId, ids))) : [],
    ids.length ? db.select({ studentId: s.learnerProjects.studentId, title: s.learnerProjects.title, score: s.learnerProjects.score })
      .from(s.learnerProjects).where(and(inArray(s.learnerProjects.studentId, ids), eq(s.learnerProjects.forUneb, true))) : [],
  ]);
  const subjects = columns.map((c) => ({ id: c.id, name: c.name, code: c.code, unebCode: c.unebCode }));
  const rows = packRows({
    candidates, subjects, terms,
    scores: scores.map((x) => ({ studentId: x.studentId, subjectId: sheetInfo.get(x.sheetId)!.subjectId, term: sheetInfo.get(x.sheetId)!.term, score: Number(x.score) })),
    published: new Set(sheets.map((x) => `${x.subjectId}|${termNo.get(x.termId)}`)),
    projects: new Map<string, PackProject>(projects.map((p) => [p.studentId, { title: p.title, score: p.score == null ? null : Number(p.score) }])),
  });
  return { rows, subjects, terms };
}
