/* UNEB continuous assessment pack for S3 and S4 on the Lower Secondary Curriculum (curriculum step 5, C-EDU-025).
   Pure, so it is unit-tested without a database. EDUCOM records one 0 to 3 score per topic (the topic's Activity of
   Integration), so the score it sends per subject is the average of those scores in the terms UNEB counts. UNEB's own
   upload format comes with its capture software and isn't public (R-EDU-037), so the file is EDUCOM's own layout.
   The download is an Excel workbook (.xlsx), as the owner asked for every EDUCOM import and export (D-EDU-064). */
import { average } from "./lsc-scores";

export type UnebSettings = { termsS3: number[]; termsS4: number[]; deadlines: { label: string; date: string }[] };
/** UNEB's March 2026 circular asks for S4 scores from Terms 1 and 2; S3 counts the whole year until a school says otherwise. */
export const DEFAULT_UNEB: UnebSettings = { termsS3: [1, 2, 3], termsS4: [1, 2], deadlines: [] };
export const unebSettings = (v: Partial<UnebSettings> | null | undefined): UnebSettings => ({
  termsS3: v?.termsS3?.length ? [...v.termsS3].sort() : DEFAULT_UNEB.termsS3,
  termsS4: v?.termsS4?.length ? [...v.termsS4].sort() : DEFAULT_UNEB.termsS4,
  deadlines: v?.deadlines ?? [],
});

export type PackCandidate = { id: string; name: string; no: string; indexNo: string | null; lin: string | null; takes: Set<string> };
export type PackSubject = { id: string; name: string; code: string; unebCode: string | null };
export type PackScore = { studentId: string; subjectId: string; term: number; score: number };
export type PackProject = { title: string; score: number | null } | null;

export type PackCell = { subjectId: string; byTerm: Record<number, number | null>; aoi: number | null; missingTerms: number[] };
export type PackRow = { candidate: PackCandidate; cells: PackCell[]; project: PackProject; problems: string[] };

/**
 * One row per candidate: for each subject they sit, the average topic score in each counted term and over all counted
 * terms, and what is missing. A term counts as missing for a subject when its sheet isn't published or the learner has no
 * score on it, because UNEB doesn't grade a candidate with partial or missing scores.
 */
export function packRows(o: {
  candidates: PackCandidate[]; subjects: PackSubject[]; scores: PackScore[]; terms: number[];
  published: Set<string>; // `${subjectId}|${term}`
  projects: Map<string, PackProject>;
}): PackRow[] {
  const bySubject = new Map(o.subjects.map((x) => [x.id, x]));
  return o.candidates.map((c) => {
    const problems: string[] = [];
    if (!c.indexNo) problems.push("No UNEB index number");
    if (!c.lin) problems.push("No LIN");
    const cells: PackCell[] = o.subjects.filter((x) => c.takes.has(x.id)).map((sub) => {
      const byTerm: Record<number, number | null> = {};
      const missingTerms: number[] = [];
      for (const t of o.terms) {
        const mine = o.scores.filter((x) => x.studentId === c.id && x.subjectId === sub.id && x.term === t).map((x) => x.score);
        byTerm[t] = o.published.has(`${sub.id}|${t}`) ? average(mine) : null;
        if (byTerm[t] == null) missingTerms.push(t);
      }
      const all = o.scores.filter((x) => x.studentId === c.id && x.subjectId === sub.id && o.terms.includes(x.term) && o.published.has(`${sub.id}|${x.term}`)).map((x) => x.score);
      return { subjectId: sub.id, byTerm, aoi: average(all), missingTerms };
    });
    for (const cell of cells) if (cell.missingTerms.length) problems.push(`${bySubject.get(cell.subjectId)!.name}: no published score for term ${cell.missingTerms.join(" and ")}`);
    const project = o.projects.get(c.id) ?? null;
    if (!project) problems.push("No project marked for UNEB");
    else if (project.score == null) problems.push("UNEB project has no score");
    return { candidate: c, cells, project, problems };
  });
}

/** Rows UNEB would not grade yet, and the count of each kind of gap, for the completeness check. */
export function completeness(rows: PackRow[]) {
  const incomplete = rows.filter((r) => r.problems.length);
  return { total: rows.length, complete: rows.length - incomplete.length, incomplete };
}

export type Cell = string | number | null;
const n1 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10) / 10);

/**
 * The pack as spreadsheet rows (for the .xlsx download), one sheet each:
 * - scores: one row per candidate and subject: centre number, index number, LIN, name, subject (UNEB code when set),
 *   each counted term's average, the AOI average, the UNEB project's title and score, and whether the candidate is complete;
 * - candidates: one row per candidate with the subjects they sit (codes), for checking the registration;
 * - gaps: one row per incomplete candidate with what is missing.
 * Scores are numbers to one decimal, blank when missing.
 */
export function packSheets(rows: PackRow[], subjects: PackSubject[], terms: number[], centreNo: string | null) {
  const bySubject = new Map(subjects.map((x) => [x.id, x]));
  const codeOf = (id: string) => { const x = bySubject.get(id)!; return x.unebCode ?? x.code; };
  const scores: Cell[][] = [["Centre number", "Index number", "LIN", "Candidate name", "Subject code", "Subject", ...terms.map((t) => `Term ${t} average`), "AOI average (0-3)", "Project title", "Project score (0-3)", "Complete"]];
  for (const r of rows) {
    const base: Cell[] = [centreNo, r.candidate.indexNo, r.candidate.lin, r.candidate.name];
    const tail: Cell[] = [r.project?.title ?? null, n1(r.project?.score), r.problems.length ? "No" : "Yes"];
    for (const c of r.cells) scores.push([...base, codeOf(c.subjectId), bySubject.get(c.subjectId)!.name, ...terms.map((t) => n1(c.byTerm[t])), n1(c.aoi), ...tail]);
    if (!r.cells.length) scores.push([...base, null, null, ...terms.map(() => null), null, ...tail]);
  }
  const candidates: Cell[][] = [["Centre number", "Index number", "LIN", "Candidate name", "Student no.", "Subjects sat", "Number of subjects"]];
  for (const r of rows) candidates.push([centreNo, r.candidate.indexNo, r.candidate.lin, r.candidate.name, r.candidate.no, r.cells.map((c) => codeOf(c.subjectId)).join(", "), r.cells.length]);
  const gaps: Cell[][] = [["Candidate name", "Index number", "What is missing"]];
  for (const r of rows) if (r.problems.length) gaps.push([r.candidate.name, r.candidate.indexNo, r.problems.join("; ")]);
  return { scores, candidates, gaps };
}

/** Days from one Kampala day to another (both YYYY-MM-DD). */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Deadlines still ahead (or today), soonest first, with days left. */
export function upcomingDeadlines(deadlines: { label: string; date: string }[], today: string) {
  return deadlines.map((d) => ({ ...d, daysLeft: daysBetween(today, d.date) })).filter((d) => d.daysLeft >= 0).sort((a, b) => a.daysLeft - b.daysLeft);
}

/** The reminder days before a deadline: two weeks, one week and the day before. */
export const REMIND_DAYS = [14, 7, 1];
export const dueReminders = (deadlines: { label: string; date: string }[], today: string) =>
  upcomingDeadlines(deadlines, today).filter((d) => REMIND_DAYS.includes(d.daysLeft));
