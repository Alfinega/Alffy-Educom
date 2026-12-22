import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { classResults } from "./results";
import { usesMarks } from "./curriculum";
import { lscReportCard } from "./lsc-report-data";
import type { SchoolSettings } from "@/db/schema";

/* Report cards as PDF files (C-EDU-035b / C-EDU-036): the same content as the printable report card page, for one learner or a
   whole class (one page or more per learner), for download, bulk printing and email to guardians. Built with pdfkit's standard
   fonts, so no font files are needed. */

type School = { name: string; motto: string | null; address: string | null; phone: string | null; settings: SchoolSettings };
type Stream = { id: string; level: string; name: string; levelId: string; curriculum: "marks" | "lsc"; campus?: string | null };
type Term = { id: string; name: string; year: string; yearId: string; number: number; startsOn: string; endsOn: string };

export type { ReportCardData } from "./report-pdf-types";
import type { ReportCardData } from "./report-pdf-types";

/** Report card data for the given learners of one class and term (published results only). */
export async function reportCards(school: School & { id: string }, stream: Stream, term: Term, studentIds: string[]): Promise<ReportCardData[]> {
  if (!studentIds.length) return [];
  const learners = await db.select({ id: s.students.id, firstName: s.students.firstName, lastName: s.students.lastName, studentNo: s.students.studentNo, house: s.students.house, lin: s.students.lin })
    .from(s.students).where(and(inArray(s.students.id, studentIds), eq(s.students.schoolId, school.id)));
  learners.sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
  if (usesMarks(stream.curriculum)) {
    const results = await classResults(school.id, stream.id, [term.id], term.yearId, school.settings.grading.scale);
    const ranked = results.filter((r) => r.position != null).length;
    return learners.map((l) => {
      const me = results.find((r) => r.student.id === l.id);
      return { learner: l, lsc: null, marks: { scores: me?.scores ?? [], average: me?.average ?? null, gpa: me?.gpa ?? null, position: me?.position ?? null, ranked } };
    });
  }
  const courseworkWeight = school.settings.lsc?.courseworkWeight ?? 20;
  const out: ReportCardData[] = [];
  for (const l of learners) {
    out.push({ learner: l, marks: null, lsc: await lscReportCard({ schoolId: school.id, studentId: l.id, streamId: stream.id, levelId: stream.levelId, term, courseworkWeight }) });
  }
  return out;
}

/** Guardians' emails per learner, for sending report cards. */
export async function guardianEmails(studentIds: string[]) {
  if (!studentIds.length) return new Map<string, string[]>();
  const rows = await db.select({ studentId: s.studentGuardians.studentId, email: s.guardians.email }).from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId)).where(inArray(s.studentGuardians.studentId, studentIds));
  const m = new Map<string, string[]>();
  for (const r of rows) if (r.email) m.set(r.studentId, [...new Set([...(m.get(r.studentId) ?? []), r.email.toLowerCase()])]);
  return m;
}
