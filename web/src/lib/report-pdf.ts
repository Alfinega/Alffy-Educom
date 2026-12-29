import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { classResults } from "./results";
import { usesMarks } from "./curriculum";
import { gradingFor } from "./grade-scales";
import { lscReportCard } from "./lsc-report-data";
import type { SchoolSettings } from "@/db/schema";
import { isLocale, type Locale } from "./i18n-dict";

/* Report cards as PDF files (C-EDU-035b / C-EDU-036): the same content as the printable report card page, for one learner or a
   whole class (one page or more per learner), for download, bulk printing and email to guardians. Drawn by report-pdf-render.ts. */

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
    const results = await classResults(school.id, stream.id, [term.id], term.yearId, gradingFor(school.settings.grading, stream.levelId).scale);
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

/** The school as a class's report cards need it: with the class level's own grade scale and pass mark (C-EDU-120). */
export const schoolForLevel = <T extends { settings: SchoolSettings }>(school: T, levelId: string): T =>
  ({ ...school, settings: { ...school.settings, grading: gradingFor(school.settings.grading, levelId) } });

/** Guardians' emails per learner, with the language each guardian chose on their EDUCOM account (English when they have none),
    for sending report cards (C-EDU-103: each guardian gets the email and the PDF in their own language). */
export async function guardianEmails(studentIds: string[]) {
  const m = new Map<string, { email: string; lang: Locale }[]>();
  if (!studentIds.length) return m;
  const rows = await db.select({ studentId: s.studentGuardians.studentId, email: s.guardians.email, language: s.users.language }).from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId)).leftJoin(s.users, eq(s.users.id, s.guardians.userId))
    .where(inArray(s.studentGuardians.studentId, studentIds));
  for (const r of rows) {
    if (!r.email) continue;
    const email = r.email.toLowerCase();
    const list = m.get(r.studentId) ?? [];
    if (!list.some((x) => x.email === email)) list.push({ email, lang: isLocale(r.language) ? r.language : "en" });
    m.set(r.studentId, list);
  }
  return m;
}
