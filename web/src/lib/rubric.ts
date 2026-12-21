/* Marking rubrics for assignments (C-EDU-015). Pure rules, unit-tested without a database. */

export type Rubric = { criteria: { name: string; levels: { label: string; points: number }[] }[] };

/**
 * Reads a rubric typed one criterion per line: "Spelling | Poor 0 | Fair 2 | Good 4".
 * Each level is a label then its points. Blank text means no rubric. Returns an error message for anything it can't read.
 */
export function parseRubric(text: string): { rubric: Rubric | null } | { error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { rubric: null };
  if (lines.length > 10) return { error: "A rubric can have up to 10 criteria (one per line)." };
  const criteria: Rubric["criteria"] = [];
  for (const [i, line] of lines.entries()) {
    const [name, ...rest] = line.split("|").map((p) => p.trim());
    if (!name) return { error: `Line ${i + 1}: start with the criterion's name, like "Spelling | Poor 0 | Good 4".` };
    if (name.length > 80) return { error: `Line ${i + 1}: the criterion's name is too long.` };
    if (rest.length < 2 || rest.length > 6) return { error: `Line ${i + 1}: give 2 to 6 levels, each a label and points, separated by |.` };
    const levels: Rubric["criteria"][number]["levels"] = [];
    for (const part of rest) {
      const m = part.match(/^(.*\S)\s+(\d{1,3})$/);
      if (!m) return { error: `Line ${i + 1}: "${part}" needs a label then a whole number of points, like "Good 4".` };
      if (m[1].length > 40) return { error: `Line ${i + 1}: the level "${m[1].slice(0, 20)}…" is too long.` };
      levels.push({ label: m[1], points: Number(m[2]) });
    }
    criteria.push({ name, levels });
  }
  const r = { criteria };
  if (rubricMax(r) < 1) return { error: "The rubric must be worth at least 1 point." };
  if (rubricMax(r) > 100) return { error: "The rubric adds up to more than 100 points; lower some levels." };
  return { rubric: r };
}

/** The most a student can score: the top level of every criterion. */
export function rubricMax(r: Rubric): number {
  return r.criteria.reduce((sum, c) => sum + Math.max(...c.levels.map((l) => l.points)), 0);
}

/** The score for the chosen level of each criterion (one index per criterion, in order). */
export function rubricScore(r: Rubric, picks: number[]): { score: number } | { error: string } {
  if (picks.length !== r.criteria.length) return { error: "Choose a level for every criterion." };
  let score = 0;
  for (const [i, c] of r.criteria.entries()) {
    const lvl = c.levels[picks[i]];
    if (!Number.isInteger(picks[i]) || !lvl) return { error: `Choose a level for "${c.name}".` };
    score += lvl.points;
  }
  return { score };
}

/** The rubric as the teacher typed it, for showing it again. */
export function rubricText(r: Rubric | null): string {
  return r ? r.criteria.map((c) => [c.name, ...c.levels.map((l) => `${l.label} ${l.points}`)].join(" | ")).join("\n") : "";
}
