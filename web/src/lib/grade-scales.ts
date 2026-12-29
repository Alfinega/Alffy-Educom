import type { GradeBand, LevelScale, SchoolSettings } from "@/db/schema";

/* Grade scales by class level (C-EDU-120). A school can give some class levels their own bands and pass mark, for example
   O-Level, A-Level and Cambridge classes; every other class keeps the school's scale. Pure, so it is unit-tested. */

type Grading = SchoolSettings["grading"];

/** The scale a class level uses, or null when it uses the school's own. */
export const scaleOf = (g: Grading, levelId: string | null | undefined): LevelScale | null =>
  (levelId && g.scales?.find((x) => x.levelIds.includes(levelId))) || null;

/** The school's grading rules as one class level sees them. The same object comes back when the level has no scale of its own. */
export function gradingFor(g: Grading, levelId: string | null | undefined): Grading {
  const own = scaleOf(g, levelId);
  return own ? { ...g, scale: own.scale, passMark: own.passMark } : g;
}

/** Tells scales apart, so points on one are never averaged with points on another. "" is the school's own. */
export const scaleKey = (g: Grading, levelId: string | null | undefined): string => scaleOf(g, levelId)?.id ?? "";

export const MAX_SCALES = 12;
export const MAX_BANDS = 20;

const band = (grade: string, min: number, points: number, remark: string): GradeBand => ({ grade, min, points, remark });

/** Starting points to edit. They are common school practice, not an examining body's official cut-offs, which change by paper and year. */
export const SCALE_TEMPLATES: { key: string; name: string; passMark: number; scale: GradeBand[] }[] = [
  { key: "o_level", name: "O-Level", passMark: 50, scale: [
    band("A", 80, 5, "Excellent"), band("B", 70, 4, "Very good"), band("C", 60, 3, "Good"), band("D", 50, 2, "Fair"), band("E", 0, 1, "Weak")] },
  { key: "a_level", name: "A-Level", passMark: 40, scale: [
    band("A", 80, 6, "Excellent"), band("B", 70, 5, "Very good"), band("C", 60, 4, "Good"), band("D", 50, 3, "Fair"), band("E", 40, 2, "Pass"), band("O", 35, 1, "Weak"), band("F", 0, 0, "Fail")] },
  { key: "cambridge", name: "Cambridge", passMark: 50, scale: [
    band("A*", 90, 8, "Excellent"), band("A", 80, 7, "Very good"), band("B", 70, 6, "Good"), band("C", 60, 5, "Fair"), band("D", 50, 4, "Pass"), band("E", 40, 3, "Weak"), band("F", 30, 2, "Weak"), band("G", 20, 1, "Weak"), band("U", 0, 0, "Fail")] },
];

/** Bands as the settings form writes them, one per line: grade, minimum mark, points, remark. */
export const bandsToText = (scale: GradeBand[]) => scale.map((b) => `${b.grade}, ${b.min}, ${b.points}, ${b.remark}`).join("\n");

export function parseBands(text: string): { bands: GradeBand[] } | { error: string } {
  const bands: GradeBand[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const [grade, min, points, ...remark] = line.split(",").map((x) => x.trim());
    if (!grade || !min || !points || !Number.isFinite(Number(min)) || !Number.isFinite(Number(points))) return { error: `Grade scale line not understood: ${line.slice(0, 80)}` };
    bands.push({ grade, min: Number(min), points: Number(points), remark: remark.join(", ") });
  }
  return { bands };
}

/** Bands highest first, or why they can't be used. */
export function checkScale(v: { name: string; passMark: number; bands: GradeBand[] }): { scale: GradeBand[] } | { error: string } {
  const name = v.name.trim();
  if (!name || name.length > 40) return { error: "Name the scale in up to 40 characters." };
  if (!Number.isFinite(v.passMark) || v.passMark < 0 || v.passMark > 100) return { error: "The pass mark must be 0 to 100." };
  if (v.bands.length < 2) return { error: "Give the scale at least two bands." };
  if (v.bands.length > MAX_BANDS) return { error: "A scale can have up to 20 bands." };
  const mins = new Set<number>(), grades = new Set<string>();
  for (const b of v.bands) {
    if (!b.grade.trim() || b.grade.length > 8) return { error: "Each grade needs a name of up to 8 characters." };
    if (!Number.isFinite(b.min) || b.min < 0 || b.min > 100) return { error: "Each band's minimum mark must be 0 to 100." };
    if (!Number.isFinite(b.points) || b.points < 0 || b.points > 100) return { error: "Each band's points must be 0 to 100." };
    if (b.remark.length > 40) return { error: "Keep each remark under 40 characters." };
    if (mins.has(b.min)) return { error: "Two bands start at the same mark." };
    if (grades.has(b.grade.toLowerCase())) return { error: "Two bands have the same grade." };
    mins.add(b.min); grades.add(b.grade.toLowerCase());
  }
  if (!mins.has(0)) return { error: "The lowest band must start at 0, so every mark gets a grade." };
  return { scale: [...v.bands].sort((a, b) => b.min - a.min) };
}

/** The school's list with one scale added or changed. A class level belongs to one scale, so ticking it here takes it off any other. */
export function withScale(list: LevelScale[], next: LevelScale): LevelScale[] {
  const others = list.map((x) => (x.id === next.id ? next : { ...x, levelIds: x.levelIds.filter((l) => !next.levelIds.includes(l)) }));
  return others.some((x) => x.id === next.id) ? others : [...others, next];
}

/** Class levels whose bands or pass mark differ between two versions of the settings. */
export function levelsChanged(before: Grading, after: Grading, levelIds: string[]): string[] {
  const sig = (g: Grading, l: string) => { const x = gradingFor(g, l); return JSON.stringify([x.passMark, x.scale]); };
  return levelIds.filter((l) => sig(before, l) !== sig(after, l));
}
