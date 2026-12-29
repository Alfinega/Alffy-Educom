/* Transcripts (C-EDU-016): a student's published results for every term on record. Pure rules, unit-tested without a database. */

export type TermLine = {
  yearId: string; year: string; termName: string; termNumber: number; className: string;
  average: number | null; gpa: number | null; position: number | null; classSize: number;
  /** Which grade scale the term's class uses (C-EDU-120). Missing = the school's own. */
  scale?: string;
  subjects: { name: string; code: string; total: number | null; grade: string | null; counted: boolean }[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Groups term lines by school year (oldest first, terms in order) and works out each year's average and GPA,
 * and the overall ones. Each term with results counts once; terms with no published results are left out of the sums.
 */
export function transcriptSummary(lines: TermLine[], yearOrder: string[]) {
  const years = yearOrder.map((yearId) => {
    const terms = lines.filter((l) => l.yearId === yearId).sort((a, b) => a.termNumber - b.termNumber);
    const withAvg = terms.filter((t) => t.average != null);
    const withGpa = terms.filter((t) => t.gpa != null);
    return {
      yearId, year: terms[0]?.year ?? "", className: terms.at(-1)?.className ?? "", terms,
      average: withAvg.length ? r1(withAvg.reduce((a, t) => a + (t.average as number), 0) / withAvg.length) : null,
      gpa: withGpa.length ? r2(withGpa.reduce((a, t) => a + (t.gpa as number), 0) / withGpa.length) : null,
    };
  }).filter((y) => y.terms.length);
  const all = lines.filter((l) => l.average != null);
  const allG = lines.filter((l) => l.gpa != null);
  // Points on one scale can't be averaged with points on another (C-EDU-120), so there is no overall GPA then.
  const mixedScales = new Set(allG.map((l) => l.scale ?? "")).size > 1;
  return {
    years,
    average: all.length ? r1(all.reduce((a, t) => a + (t.average as number), 0) / all.length) : null,
    gpa: allG.length && !mixedScales ? r2(allG.reduce((a, t) => a + (t.gpa as number), 0) / allG.length) : null,
    mixedScales,
    termsWithResults: all.length,
  };
}
