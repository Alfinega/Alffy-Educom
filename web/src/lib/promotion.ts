import "server-only";
import { and, asc, eq, gt, inArray, isNotNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { classResults } from "./results";
import { gradingFor } from "./grade-scales";
import { promotionDecision } from "./grading";
import { activeYear, streamsOf } from "./queries";
import { lscTranscriptYear } from "./lsc-report-data";
import { lscPromotionDecision, lscRule } from "./lsc-promotion";
import type { PromotionResult, SchoolSettings } from "@/db/schema";

/** Proposed decisions for one stream. Marks classes: the active year's published results averaged across its terms.
    Classes on the Lower Secondary Curriculum: the school's LSC policy on each learner's year levels (C-EDU-031). */
export async function proposePromotion(schoolId: string, streamId: string, settings: SchoolSettings) {
  const year = await activeYear(schoolId);
  if (!year) return null;
  const terms = await db.select({ id: s.terms.id }).from(s.terms).where(eq(s.terms.yearId, year.id));
  const streams = await streamsOf(schoolId);
  const stream = streams.find((x) => x.id === streamId);
  if (!stream) return null;
  const nextYear = await db.query.academicYears.findFirst({
    where: and(eq(s.academicYears.schoolId, schoolId), gt(s.academicYears.startsOn, year.startsOn)), orderBy: asc(s.academicYears.startsOn),
  });
  const nextLevelStreams = streams.filter((x) => x.sortOrder === stream.sortOrder + 1);
  const target = nextLevelStreams.find((x) => x.name === stream.name) ?? nextLevelStreams[0];
  const isFinal = stream.isFinal || !target;
  const lsc = stream.curriculum === "lsc";
  let decisions: PromotionResult[];
  if (lsc) {
    const rule = lscRule(settings.promotion.lsc);
    const students = await db.select({ id: s.students.id, firstName: s.students.firstName, lastName: s.students.lastName })
      .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
      .where(and(eq(s.enrolments.streamId, streamId), eq(s.enrolments.yearId, year.id), eq(s.enrolments.schoolId, schoolId)))
      .orderBy(asc(s.students.lastName));
    const withProject = new Set(students.length
      ? (await db.select({ id: s.learnerProjects.studentId }).from(s.learnerProjects).innerJoin(s.terms, eq(s.terms.id, s.learnerProjects.termId))
          .where(and(inArray(s.learnerProjects.studentId, students.map((x) => x.id)), eq(s.terms.yearId, year.id), isNotNull(s.learnerProjects.score)))).map((r) => r.id)
      : []);
    const cw = settings.lsc?.courseworkWeight ?? 20;
    decisions = await Promise.all(students.map(async (st) => {
      const y = await lscTranscriptYear({ studentId: st.id, yearId: year.id, year: year.name, className: "", courseworkWeight: cw });
      return lscPromotionDecision({ studentId: st.id, name: `${st.firstName} ${st.lastName}` }, y.subjects.map((x) => ({ name: x.name, level: x.level })), withProject.has(st.id), rule, isFinal);
    }));
  } else {
    const grading = gradingFor(settings.grading, stream.levelId);
    const results = await classResults(schoolId, streamId, terms.map((t) => t.id), year.id, grading.scale);
    decisions = results.map((r) => promotionDecision({ studentId: r.student.id, name: r.name }, r.scores, { ...settings, grading }, isFinal));
  }
  return { year, nextYear, stream, target, lsc, decisions };
}
