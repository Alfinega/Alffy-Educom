import "server-only";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { subjectBlocks, yearSummary, type AttendanceTally, type LscYear, type SubjectIn } from "./lsc-report";

/* Database side of the Lower Secondary Curriculum report card and transcript (C-EDU-024). Only published sheets count,
   so parents never see scores a teacher is still working on. */

const num = (v: string | null | undefined) => (v == null ? null : Number(v));

/** Who teaches each subject in a class, by name, for the initials column; falls back to whoever last saved the sheet. */
async function teacherNames(streamId: string, sheets: { subjectId: string; updatedBy: string | null }[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!sheets.length) return names;
  const assigned = await db.select({ subjectId: s.teachingAssignments.subjectId, name: s.users.name })
    .from(s.teachingAssignments).innerJoin(s.memberships, eq(s.memberships.id, s.teachingAssignments.membershipId)).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.teachingAssignments.streamId, streamId), inArray(s.teachingAssignments.subjectId, sheets.map((x) => x.subjectId))));
  for (const a of assigned) if (!names.has(a.subjectId)) names.set(a.subjectId, a.name);
  const savers = sheets.filter((x) => !names.has(x.subjectId) && x.updatedBy).map((x) => x.updatedBy!);
  if (savers.length) {
    const users = await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, savers));
    const byId = new Map(users.map((u) => [u.id, u.name]));
    for (const x of sheets) if (!names.has(x.subjectId) && x.updatedBy && byId.has(x.updatedBy)) names.set(x.subjectId, byId.get(x.updatedBy)!);
  }
  return names;
}

/** Topic scores of one learner, per subject, from every published sheet of a school year (for the year-end summary). */
async function yearScores(studentId: string, yearId: string) {
  return (await db.select({ subjectId: s.lscSheets.subjectId, score: s.competencyScores.score })
    .from(s.competencyScores).innerJoin(s.lscSheets, eq(s.lscSheets.id, s.competencyScores.sheetId)).innerJoin(s.terms, eq(s.terms.id, s.lscSheets.termId))
    .where(and(eq(s.competencyScores.studentId, studentId), eq(s.terms.yearId, yearId), eq(s.lscSheets.status, "published"))))
    .map((r) => ({ subjectId: r.subjectId, score: Number(r.score) }));
}

/** The end-of-year assessment per subject: entered on the year's last term sheet (published only). */
async function endOfYearScores(studentId: string, yearId: string): Promise<{ map: Map<string, number | null>; subjects: string[] }> {
  const [{ last }] = await db.select({ last: sql<number>`max(${s.terms.number})` }).from(s.terms).where(eq(s.terms.yearId, yearId));
  const rows = await db.select({ subjectId: s.lscSheets.subjectId, eoy: s.lscSubjectNotes.endOfYear })
    .from(s.lscSubjectNotes).innerJoin(s.lscSheets, eq(s.lscSheets.id, s.lscSubjectNotes.sheetId)).innerJoin(s.terms, eq(s.terms.id, s.lscSheets.termId))
    .where(and(eq(s.lscSubjectNotes.studentId, studentId), eq(s.terms.yearId, yearId), eq(s.terms.number, last ?? 0), eq(s.lscSheets.status, "published")));
  return { map: new Map(rows.map((r) => [r.subjectId, num(r.eoy)])), subjects: rows.map((r) => r.subjectId) };
}

async function subjectsById(ids: string[]): Promise<SubjectIn[]> {
  if (!ids.length) return [];
  return db.select({ id: s.subjects.id, name: s.subjects.name, code: s.subjects.code }).from(s.subjects).where(inArray(s.subjects.id, [...new Set(ids)]));
}

/** Everything on one learner's LSC report card for a term. */
export async function lscReportCard(o: {
  schoolId: string; studentId: string; streamId: string; levelId: string;
  term: { id: string; yearId: string; number: number; startsOn: string; endsOn: string }; courseworkWeight: number;
}) {
  const sheets = await db.select().from(s.lscSheets)
    .where(and(eq(s.lscSheets.schoolId, o.schoolId), eq(s.lscSheets.termId, o.term.id), eq(s.lscSheets.streamId, o.streamId), eq(s.lscSheets.status, "published")));
  const sheetIds = sheets.map((x) => x.id);
  const subjectIds = sheets.map((x) => x.subjectId);
  const [subjects, topics, scores, notes, teacher, projects, att, [{ last }]] = await Promise.all([
    subjectsById(subjectIds),
    subjectIds.length ? db.select().from(s.curriculumTopics).where(and(inArray(s.curriculumTopics.subjectId, subjectIds), eq(s.curriculumTopics.levelId, o.levelId), eq(s.curriculumTopics.term, o.term.number))) : [],
    sheetIds.length ? db.select().from(s.competencyScores).where(and(inArray(s.competencyScores.sheetId, sheetIds), eq(s.competencyScores.studentId, o.studentId))) : [],
    sheetIds.length ? db.select().from(s.lscSubjectNotes).where(and(inArray(s.lscSubjectNotes.sheetId, sheetIds), eq(s.lscSubjectNotes.studentId, o.studentId))) : [],
    teacherNames(o.streamId, sheets),
    db.select({ title: s.learnerProjects.title, score: s.learnerProjects.score, forUneb: s.learnerProjects.forUneb, subject: s.subjects.name })
      .from(s.learnerProjects).leftJoin(s.subjects, eq(s.subjects.id, s.learnerProjects.subjectId))
      .where(and(eq(s.learnerProjects.studentId, o.studentId), eq(s.learnerProjects.termId, o.term.id))).orderBy(asc(s.learnerProjects.title)),
    db.select({ status: s.attendance.status, n: sql<number>`count(*)::int` }).from(s.attendance)
      .where(and(eq(s.attendance.studentId, o.studentId), gte(s.attendance.date, o.term.startsOn), lte(s.attendance.date, o.term.endsOn))).groupBy(s.attendance.status),
    db.select({ last: sql<number>`max(${s.terms.number})` }).from(s.terms).where(eq(s.terms.yearId, o.term.yearId)),
  ]);
  const subjectOfSheet = new Map(sheets.map((x) => [x.id, x.subjectId]));
  const blocks = subjectBlocks({
    subjects,
    topics: topics.map((t) => ({ id: t.id, subjectId: t.subjectId, title: t.title, competency: t.competency, sortOrder: t.sortOrder })),
    scores: new Map(scores.map((x) => [x.topicId, Number(x.score)])),
    notes: notes.map((n) => ({ subjectId: subjectOfSheet.get(n.sheetId)!, genericSkills: n.genericSkills, remark: n.remark, endOfYear: num(n.endOfYear) })),
    teacher,
  });
  const tally: AttendanceTally = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const a of att) tally[a.status] = Number(a.n);
  const isLastTerm = o.term.number === last;
  let year: ReturnType<typeof yearSummary> = [];
  if (isLastTerm) {
    const [ys, eoy] = await Promise.all([yearScores(o.studentId, o.term.yearId), endOfYearScores(o.studentId, o.term.yearId)]);
    year = yearSummary(await subjectsById([...ys.map((x) => x.subjectId), ...eoy.subjects]), ys, eoy.map, o.courseworkWeight);
  }
  return {
    blocks: blocks.filter((b) => b.topics.length || b.genericSkills || b.remark),
    projects: projects.map((p) => ({ ...p, score: num(p.score) })),
    attendance: tally, isLastTerm, year,
  };
}

/** The LSC part of a transcript for one school year: each subject's year level, plus the year's projects. */
export async function lscTranscriptYear(o: { studentId: string; yearId: string; year: string; className: string; courseworkWeight: number }): Promise<LscYear> {
  const [ys, eoy, projects] = await Promise.all([
    yearScores(o.studentId, o.yearId),
    endOfYearScores(o.studentId, o.yearId),
    db.select({ title: s.learnerProjects.title, score: s.learnerProjects.score, forUneb: s.learnerProjects.forUneb, subject: s.subjects.name })
      .from(s.learnerProjects).innerJoin(s.terms, eq(s.terms.id, s.learnerProjects.termId)).leftJoin(s.subjects, eq(s.subjects.id, s.learnerProjects.subjectId))
      .where(and(eq(s.learnerProjects.studentId, o.studentId), eq(s.terms.yearId, o.yearId))).orderBy(asc(s.terms.number), asc(s.learnerProjects.title)),
  ]);
  const subjects = await subjectsById([...ys.map((x) => x.subjectId), ...eoy.subjects]);
  return {
    yearId: o.yearId, year: o.year, className: o.className,
    subjects: yearSummary(subjects, ys, eoy.map, o.courseworkWeight),
    projects: projects.map((p) => ({ ...p, score: num(p.score) })),
  };
}

/** UNEB results on record for a learner, newest first, with the year's name. */
export async function unebResultsOf(studentId: string) {
  return db.select({ r: s.unebResults, year: s.academicYears.name }).from(s.unebResults).innerJoin(s.academicYears, eq(s.academicYears.id, s.unebResults.yearId))
    .where(eq(s.unebResults.studentId, studentId)).orderBy(sql`${s.academicYears.startsOn} desc`);
}
