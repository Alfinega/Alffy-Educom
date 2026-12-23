/* Report card, transcript and UNEB results for the Lower Secondary Curriculum (curriculum step 4, C-EDU-024).
   Pure, so it is unit-tested without a database. Scores are NCDC's 0 to 3 scale from the competency gradebook (C-EDU-023). */
import { average, descriptorFor, yearLevel, type Descriptor } from "./lsc-scores";
import { fill } from "./i18n-dict";

export type TopicIn = { id: string; subjectId: string; title: string; competency: string; sortOrder: number };
export type SubjectIn = { id: string; name: string; code: string };
export type NoteIn = { subjectId: string; genericSkills: string | null; remark: string | null; endOfYear: number | null };

export type TopicRow = { title: string; competency: string; score: number | null; descriptor: Descriptor | null };
export type SubjectBlock = {
  subjectId: string; name: string; code: string; topics: TopicRow[]; average: number | null; descriptor: Descriptor | null;
  genericSkills: string | null; remark: string | null; initials: string;
};

/** "Grace Nakato" → "G.N."; one name → its first letter. */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts.map((p) => `${p[0].toUpperCase()}.`).join("") : "";
}

/**
 * One block per published subject on a term's report card: each topic of the term with the learner's score and its
 * descriptor, the term average of the topics scored, the generic skills comment, the remark and the teacher's initials.
 * Subjects come in name order and topics in their syllabus order; a topic the learner wasn't scored on shows a dash.
 */
export function subjectBlocks(input: {
  subjects: SubjectIn[]; topics: TopicIn[]; scores: Map<string, number>; notes: NoteIn[]; teacher: Map<string, string>;
}): SubjectBlock[] {
  return [...input.subjects].sort((a, b) => a.name.localeCompare(b.name)).map((sub) => {
    const topics = input.topics.filter((t) => t.subjectId === sub.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
      .map((t) => { const score = input.scores.get(t.id) ?? null; return { title: t.title, competency: t.competency, score, descriptor: descriptorFor(score) }; });
    const avg = average(topics.map((t) => t.score));
    const note = input.notes.find((n) => n.subjectId === sub.id);
    return {
      subjectId: sub.id, name: sub.name, code: sub.code, topics, average: avg, descriptor: descriptorFor(avg),
      genericSkills: note?.genericSkills ?? null, remark: note?.remark ?? null, initials: initials(input.teacher.get(sub.id)),
    };
  });
}

export type YearSummaryRow = {
  subjectId: string; name: string; code: string; topicsScored: number;
  coursework: number | null; endOfYear: number | null; level: number | null; descriptor: Descriptor | null; complete: boolean;
};

/**
 * Year-end summary per subject: coursework is the average of every topic score of the year, weighted with the
 * end-of-year assessment (school setting, 20/80 by default). Without both parts the level is shown as incomplete.
 */
export function yearSummary(
  subjects: SubjectIn[], yearScores: { subjectId: string; score: number }[], endOfYear: Map<string, number | null>, courseworkWeight = 20,
): YearSummaryRow[] {
  return [...subjects].sort((a, b) => a.name.localeCompare(b.name)).map((sub) => {
    const mine = yearScores.filter((x) => x.subjectId === sub.id).map((x) => x.score);
    const coursework = average(mine);
    const eoy = endOfYear.get(sub.id) ?? null;
    const y = yearLevel(coursework, eoy, courseworkWeight);
    return { subjectId: sub.id, name: sub.name, code: sub.code, topicsScored: mine.length, coursework, endOfYear: eoy, level: y.level, descriptor: descriptorFor(y.level), complete: y.complete };
  }).filter((r) => r.topicsScored > 0 || r.endOfYear != null);
}

export type AttendanceTally = { present: number; late: number; absent: number; excused: number };
/** Days present (on time or late) out of days marked; null when nothing was marked. */
export function attendanceLine(a: AttendanceTally, t: (en: string) => string = (en) => en): string | null {
  const marked = a.present + a.late + a.absent + a.excused;
  if (!marked) return null;
  return `${fill(t("%s of %s days present"), a.present + a.late, marked)}${a.late ? ` ${fill(t("(%s late)"), a.late)}` : ""}${a.absent ? `, ${fill(t("%s absent"), a.absent)}` : ""}${a.excused ? `, ${fill(t("%s excused"), a.excused)}` : ""}`;
}

/* ───────── UNEB results (gap item 14). EDUCOM only records what UNEB awards; it never works grades out. ───────── */

export const UNEB_GRADES = [
  { grade: "A", label: "Exceptional" },
  { grade: "B", label: "Outstanding" },
  { grade: "C", label: "Satisfactory" },
  { grade: "D", label: "Basic" },
  { grade: "E", label: "Elementary" },
] as const;
export type UnebGrade = (typeof UNEB_GRADES)[number]["grade"];
export const unebGradeLabel = (g: string | null | undefined) => UNEB_GRADES.find((x) => x.grade === g)?.label ?? null;

export const UNEB_RESULTS: Record<1 | 2 | 3, string> = {
  1: "Result 1: qualifies for the UCE certificate",
  2: "Result 2: no certificate (a compulsory subject missed, fewer than 8 subjects, or no project score)",
  3: "Result 3: no certificate (E in every subject)",
};

export type UnebRecord = { result: 1 | 2 | 3 | null; projectGrade: string | null; grades: { subjectId: string; code: string; name: string; grade: string }[] };

/**
 * Plain checks on what a school typed, shown as warnings next to the saved row. They never change what is saved,
 * because UNEB's own rules decide the result (its cut-offs aren't published).
 */
export function unebWarnings(r: UnebRecord, subjectsTaken: number): string[] {
  const w: string[] = [];
  const n = r.grades.length;
  if (r.result == null && (n || r.projectGrade)) w.push("No result (1, 2 or 3) entered yet.");
  if (r.result === 1 && !r.projectGrade) w.push("Result 1 but no project grade: UNEB doesn't award Result 1 without a project score.");
  if (r.result === 1 && n && r.grades.every((g) => g.grade === "E")) w.push("Result 1 with E in every subject: UNEB gives Result 3 for that.");
  if (r.result != null && n < subjectsTaken) w.push(`Grades for ${n} of the ${subjectsTaken} subjects this learner takes.`);
  return w;
}

/** The transcript's LSC part for one school year: the year summary plus that year's projects. */
export type LscYear = { yearId: string; year: string; className: string; subjects: YearSummaryRow[]; projects: { title: string; subject: string | null; score: number | null; forUneb: boolean }[] };

