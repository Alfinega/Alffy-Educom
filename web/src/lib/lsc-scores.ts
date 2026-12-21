/* NCDC's 0 to 3 competency scale for the Lower Secondary Curriculum (curriculum step 3). Pure, so it is unit-tested.
   Bands from the research (press reports and a sample report card; R-EDU-031): 2.5–3.0 Outstanding, 1.5–2.49 Moderate,
   below 1.5 Basic. A raw mark is scaled to 3 and rounded to one decimal (7 out of 10 → 2.1). */

export type Descriptor = { level: 1 | 2 | 3; label: "Basic" | "Moderate" | "Outstanding"; meaning: string };

export const DESCRIPTORS: Descriptor[] = [
  { level: 3, label: "Outstanding", meaning: "Most or all learning outcomes achieved" },
  { level: 2, label: "Moderate", meaning: "Many learning outcomes achieved, enough for overall achievement" },
  { level: 1, label: "Basic", meaning: "Few learning outcomes achieved, not enough for overall achievement" },
];

export const round1 = (n: number) => Math.round(n * 10 + Number.EPSILON * 10) / 10;

export function descriptorFor(score: number | null | undefined): Descriptor | null {
  if (score == null || Number.isNaN(score)) return null;
  if (score >= 2.5) return DESCRIPTORS[0];
  if (score >= 1.5) return DESCRIPTORS[1];
  return DESCRIPTORS[2];
}

/** What a teacher types into a score box ("2.4" or "7/10"); shared with the form schema. */
export { parseCompetencyScore as parseScore } from "@educom/brain/schemas";

export function average(xs: (number | null | undefined)[]): number | null {
  const v = xs.filter((x): x is number => x != null && !Number.isNaN(x));
  return v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

/** A project's overall score: the average of implementation, reporting and dissemination that were scored. */
export const projectScore = (p: { implementation: number | null; reporting: number | null; dissemination: number | null }) =>
  average([p.implementation, p.reporting, p.dissemination]);

/**
 * Year-end level out of 3: coursework (the average of the year's topic scores) weighted with the end-of-year
 * assessment. Without an end-of-year score the level is the coursework alone, marked incomplete.
 */
export function yearLevel(coursework: number | null, endOfYear: number | null, courseworkWeight = 20): { level: number | null; complete: boolean } {
  if (coursework == null && endOfYear == null) return { level: null, complete: false };
  if (endOfYear == null) return { level: coursework, complete: false };
  if (coursework == null) return { level: endOfYear, complete: false };
  const w = Math.min(100, Math.max(0, courseworkWeight)) / 100;
  return { level: round1(coursework * w + endOfYear * (1 - w)), complete: true };
}

/** Which learners take a subject: everyone, except that an S3–S4 elective is taken only by those who chose it. */
export function takesSubject(
  subject: { id: string; lscCompulsoryUpper: boolean; lscElectiveGroup: string | null },
  upperYears: boolean,
  chosen: Set<string> | undefined,
): boolean {
  if (!upperYears || subject.lscCompulsoryUpper || !subject.lscElectiveGroup) return true;
  return !!chosen?.has(subject.id);
}
