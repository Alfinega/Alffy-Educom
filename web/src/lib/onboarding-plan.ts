/* School onboarding (Uganda first, decision D-011). Pure: builds what a new school starts with, so it is unit-tested. */

export type Stage = "nursery" | "primary" | "lower_secondary" | "upper_secondary";

/**
 * The stages EDUCOM serves for now: secondary schools only (owner's decision, 21 Dec 2026). Nursery and primary stay in
 * the database enum and in the lists below so they can come back by adding them here; until then new schools can't
 * pick them, and classes at those stages are hidden everywhere (see streamsOf and levelsOf). Nothing is deleted.
 */
export const OFFERED_STAGES: readonly Stage[] = ["lower_secondary", "upper_secondary"];
export const isOffered = (stage: string): boolean => (OFFERED_STAGES as readonly string[]).includes(stage);
/** A subject is shown when it is taught at every stage (no stages) or at one EDUCOM serves. */
export const subjectOffered = (stages: readonly string[]): boolean => stages.length === 0 || stages.some(isOffered);

const ALL_STAGES: { value: Stage; label: string }[] = [
  { value: "nursery", label: "Nursery (Baby, Middle, Top)" },
  { value: "primary", label: "Primary (P1 to P7, PLE)" },
  { value: "lower_secondary", label: "O-Level (S1 to S4, UCE)" },
  { value: "upper_secondary", label: "A-Level (S5 to S6, UACE)" },
];
/** The stages a new school can pick, in order. */
export const STAGES = ALL_STAGES.filter((x) => isOffered(x.value));

const LEVELS: Record<Stage, string[]> = {
  nursery: ["Baby Class", "Middle Class", "Top Class"],
  primary: ["P1", "P2", "P3", "P4", "P5", "P6", "P7"],
  lower_secondary: ["S1", "S2", "S3", "S4"],
  upper_secondary: ["S5", "S6"],
};
const ORDER: Stage[] = ["nursery", "primary", "lower_secondary", "upper_secondary"].filter(isOffered) as Stage[];

/** Levels for the stages a school offers, in order. The last level of the highest stage is the graduating level. */
export function levelPlan(stages: Stage[]): { stage: Stage; name: string; sortOrder: number; isFinal: boolean }[] {
  const chosen = ORDER.filter((x) => stages.includes(x));
  const rows = chosen.flatMap((stage) => LEVELS[stage].map((name) => ({ stage, name })));
  return rows.map((r, i) => ({ ...r, sortOrder: i + 1, isFinal: i === rows.length - 1 }));
}

/** Three terms across the year with a three-week holiday between them (dates can be edited later). */
export function termPlan(startsOn: string, endsOn: string): { name: string; number: number; startsOn: string; endsOn: string }[] {
  const day = 86_400_000;
  const start = Date.parse(startsOn), end = Date.parse(endsOn);
  if (!(end > start)) throw new Error("The year must end after it starts.");
  const total = Math.round((end - start) / day) + 1;
  const holiday = total >= 120 ? 21 : 0;
  const len = Math.floor((total - 2 * holiday) / 3);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return [0, 1, 2].map((i) => {
    const s = start + i * (len + holiday) * day;
    const e = i === 2 ? end : s + (len - 1) * day;
    return { name: `Term ${i + 1}`, number: i + 1, startsOn: iso(s), endsOn: iso(e) };
  });
}

/** Starter departments. Schools rename or remove them on the Campuses and departments page. */
export const STARTER_DEPARTMENTS: { name: string; kind: "academic" | "office" }[] = [
  { name: "Languages", kind: "academic" }, { name: "Sciences", kind: "academic" }, { name: "Mathematics", kind: "academic" },
  { name: "Humanities", kind: "academic" }, { name: "Finance", kind: "office" }, { name: "Administration", kind: "office" },
];

/** Starter subjects per stage (common Ugandan subjects; the school edits the list). */
export function subjectPlan(stages: Stage[]): { name: string; code: string; department: string; category: "core" | "elective" | "extra"; stages: Stage[] }[] {
  const out: { name: string; code: string; department: string; category: "core" | "elective" | "extra"; stages: Stage[] }[] = [];
  const add = (name: string, code: string, department: string, category: "core" | "elective" | "extra", at: Stage[]) => {
    const where = at.filter((x) => stages.includes(x) && isOffered(x));
    if (where.length) out.push({ name, code, department, category, stages: where });
  };
  const sec: Stage[] = ["lower_secondary", "upper_secondary"];
  add("English Language", "ENG", "Languages", "core", ["primary", "lower_secondary"]);
  add("Mathematics", "MTC", "Mathematics", "core", ["primary", "lower_secondary", "upper_secondary"]);
  add("Literacy", "LIT", "Languages", "core", ["nursery", "primary"]);
  add("Science", "SCI", "Sciences", "core", ["primary"]);
  add("Social Studies", "SST", "Humanities", "core", ["primary"]);
  add("Biology", "BIO", "Sciences", "core", sec);
  add("Chemistry", "CHE", "Sciences", "core", sec);
  add("Physics", "PHY", "Sciences", "core", sec);
  add("History and Political Education", "HPE", "Humanities", "core", ["lower_secondary"]);
  add("Geography", "GEO", "Humanities", "core", sec);
  add("General Paper", "GP", "Languages", "core", ["upper_secondary"]);
  return out;
}

/** School code from the name when none is given: initials plus a number, e.g. "LHS-001". */
export function schoolCode(name: string, taken: string[]): string {
  const initials = name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).map((w) => w[0].toUpperCase()).join("").slice(0, 5) || "SCH";
  for (let n = 1; ; n++) {
    const code = `${initials}-${String(n).padStart(3, "0")}`;
    if (!taken.includes(code)) return code;
  }
}

/** The first academic year a new school is set up for: next year from October onwards (Kampala time). */
export function defaultFirstYear(now = new Date()): number {
  const kampala = new Date(now.getTime() + 3 * 3600_000);
  return kampala.getUTCMonth() >= 9 ? kampala.getUTCFullYear() + 1 : kampala.getUTCFullYear();
}
