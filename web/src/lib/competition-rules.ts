/* School competitions (C-EDU-113, any kind of contest since C-EDU-119). Pure rules, shared by the server, the forms and the
   tests; no database here. */

export const KINDS = ["sports", "debate", "arts", "science", "quiz", "other"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<Kind, string> = { sports: "Sports", debate: "Debate", arts: "Music, dance and drama", science: "Science fair", quiz: "Quiz", other: "Another contest" };
/** What the form fills in when a teacher picks a kind for a new competition. Only a start: every line can be changed. */
export const KIND_START: Record<Kind, { stages: string[]; categories: string[] }> = {
  sports: { stages: ["House matches", "Between schools", "Finals"], categories: ["Football", "Netball", "Volleyball", "Athletics"] },
  debate: { stages: ["School round", "District round", "Finals"], categories: ["Junior", "Senior"] },
  arts: { stages: ["School round", "District round", "Finals"], categories: ["Singing", "Instruments", "Traditional dance", "Drama", "Poetry"] },
  science: { stages: ["School fair", "District fair", "National fair"], categories: ["Biology", "Chemistry", "Physics", "Agriculture", "Environment"] },
  quiz: { stages: ["First round", "Semi-finals", "Finals"], categories: [] },
  other: { stages: [""], categories: [] },
};

export type Stage = { name: string; startsOn: string; endsOn: string };
export const MAX_STAGES = 8;
export const MAX_CATEGORIES = 10;
export const MAX_FEE = 100_000_000;
export const ENTRY_STATUSES = ["in", "out", "withdrawn"] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];
export const STATUS_LABEL: Record<EntryStatus, string> = { in: "Taking part", out: "Didn't go through", withdrawn: "Withdrew" };

const isDay = (v: string) => { const d = new Date(`${v}T12:00:00Z`); return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; };

/** "Football, Netball" or one a line, without blanks or repeats. */
export function parseCategories(text: string): string[] {
  const out: string[] = [];
  for (const c of text.split(/[\n,;]+/).map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean)) if (!out.some((x) => x.toLowerCase() === c.toLowerCase())) out.push(c);
  return out;
}

export type CompetitionInput = { kind: string; name: string; organiser: string; details: string; stages: Stage[]; categories: string[]; fee: number };

/** Why this competition can't be saved, or null. */
export function competitionRefusal(v: CompetitionInput): string | null {
  if (!(KINDS as readonly string[]).includes(v.kind)) return "Choose what kind of competition it is.";
  if (v.name.trim().length < 3 || v.name.trim().length > 120) return "Give the competition a name of 3 to 120 characters.";
  if (v.organiser.length > 120) return "Keep the organiser's name under 120 characters.";
  if (v.details.length > 4000) return "Keep the details under 4,000 characters.";
  if (!v.stages.length || v.stages.length > MAX_STAGES) return `Add 1 to ${MAX_STAGES} stages.`;
  for (const [i, x] of v.stages.entries()) {
    if (!x.name.trim() || x.name.length > 60) return `Stage ${i + 1} needs a name of up to 60 characters.`;
    if (!isDay(x.startsOn) || !isDay(x.endsOn)) return `Stage ${i + 1} needs a first and a last day.`;
    if (x.endsOn < x.startsOn) return `Stage ${i + 1} ends before it starts.`;
    if (i && x.startsOn < v.stages[i - 1].startsOn) return `Stage ${i + 1} starts before the stage above it. Put the stages in order.`;
  }
  if (v.categories.length > MAX_CATEGORIES || v.categories.some((c) => c.length > 60)) return `Use up to ${MAX_CATEGORIES} categories, each under 60 characters.`;
  if (!Number.isInteger(v.fee) || v.fee < 0 || v.fee > MAX_FEE) return "Give the fee as a whole amount, or leave it empty.";
  return null;
}

/** Where the competition is today: the stage running, else the next one, else the last. */
export function stageNow(stages: Stage[], today: string): { index: number; when: "before" | "during" | "after" } {
  const on = stages.findLastIndex((x) => x.startsOn <= today && x.endsOn >= today);
  if (on >= 0) return { index: on, when: "during" };
  const next = stages.findIndex((x) => x.startsOn > today);
  return next >= 0 ? { index: next, when: "before" } : { index: stages.length - 1, when: "after" };
}

/** A learner's category: the only one there is, or one of the listed ones. Null when the choice isn't valid. */
export function categoryFor(categories: string[], wanted: string): string | null {
  if (!categories.length) return "";
  if (!wanted) return categories.length === 1 ? categories[0] : null;
  return categories.find((c) => c === wanted) ?? null;
}
