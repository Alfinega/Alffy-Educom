/* Moderation appeals, age ratings and plagiarism checks (C-EDU-056). Pure rules, tested in tests/moderation-rules.test.ts. */

export const AGE_RATINGS = ["all", "13", "16", "18"] as const;
export type AgeRating = (typeof AGE_RATINGS)[number];
export const AGE_LABEL: Record<AgeRating, string> = { all: "Everyone", "13": "13 and over", "16": "16 and over", "18": "18 and over" };

/** Whether a viewer of this age may see content with this rating. Null age means an adult (staff, parents). */
export const ratingAllows = (rating: string | null | undefined, age: number | null) =>
  !rating || rating === "all" || age === null || age >= Number(rating);

/** The ratings a viewer of this age may see, for filtering lists in the database. */
export const ratingsFor = (age: number | null): AgeRating[] => AGE_RATINGS.filter((r) => ratingAllows(r, age));

/* Plagiarism within one school: overlapping five-word runs between two written answers. */
export const SHINGLE = 5;
export const MIN_WORDS = 40;
export const FLAG_AT = 0.4;

export function words(text: string) {
  return text.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
}
export function shingles(text: string, k = SHINGLE) {
  const w = words(text);
  const out = new Set<string>();
  for (let i = 0; i + k <= w.length; i++) out.add(w.slice(i, i + k).join(" "));
  return out;
}
/** Share of the smaller answer's five-word runs that also appear in the other (0 to 1). Null when either is too short to judge. */
export function overlap(a: string, b: string): number | null {
  if (words(a).length < MIN_WORDS || words(b).length < MIN_WORDS) return null;
  const A = shingles(a), B = shingles(b);
  const [small, big] = A.size <= B.size ? [A, B] : [B, A];
  if (!small.size) return null;
  let hit = 0;
  for (const s of small) if (big.has(s)) hit++;
  return hit / small.size;
}

/** The closest other answers above the flag line, highest first. */
export function matches<T extends { id: string; body: string }>(mine: { id: string; body: string }, others: T[], limit = 3) {
  return others.filter((o) => o.id !== mine.id).map((o) => ({ other: o, score: overlap(mine.body, o.body) }))
    .filter((x): x is { other: T; score: number } => x.score !== null && x.score >= FLAG_AT).sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Appeals: one per item, by its author, while it is hidden. */
export function appealProblem(item: { authorId: string; hidden: boolean }, by: string, existing: boolean): string | null {
  if (item.authorId !== by) return "Only the person who wrote it can appeal.";
  if (!item.hidden) return "It isn't hidden, so there's nothing to appeal.";
  if (existing) return "You have already appealed this. The school will decide.";
  return null;
}
