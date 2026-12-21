/* Curricula (curriculum step 1). Pure: which curriculum a class level follows, the NCDC lower secondary subject list,
   and the identifier formats, so it is unit-tested. Research: Claude doc "Uganda's competency-based curriculum and
   what EDUCOM needs" (21 Dec 2026). */

export type Curriculum = "marks" | "lsc";
export type ElectiveGroup = "practical" | "language" | "religious";

export const CURRICULA: Record<Curriculum, { label: string; short: string }> = {
  marks: { label: "Marks-based (marks out of 100, grades, positions)", short: "Marks-based" },
  lsc: { label: "Lower Secondary Curriculum (NCDC 2019, competency-based)", short: "Lower Secondary Curriculum" },
};

export const ELECTIVE_GROUPS: Record<ElectiveGroup, string> = {
  practical: "Practical subjects",
  language: "Languages",
  religious: "Religious Education",
};

/** The competency-based curriculum is in use for S1 to S4 only; A-level and primary stay marks-based for now. */
export function curriculumChoices(stage: string): Curriculum[] {
  return stage === "lower_secondary" ? ["lsc", "marks"] : ["marks"];
}

/** What a new school's levels start on: O-Level follows the Lower Secondary Curriculum. */
export function defaultCurriculum(stage: string): Curriculum {
  return curriculumChoices(stage)[0];
}

/** New-curriculum classes are not ranked and have no GPA, pass mark or A to F grade on the school's reports. */
export function usesMarks(c: Curriculum | null | undefined): boolean {
  return c !== "lsc";
}

export type CatalogueSubject = {
  name: string;
  code: string;
  department: string;
  /** Compulsory in S1 and S2. */
  lower: boolean;
  /** Compulsory in S3 and S4. */
  upper: boolean;
  /** Elective group in S3 and S4 (only when not compulsory there). */
  group: ElectiveGroup | null;
  aliases?: string[];
};

/**
 * NCDC lower secondary subject menu (framework 2019). The school offers 12. In S1 and S2 a learner takes 11 compulsory
 * subjects (one of them Religious Education: Christian or Islamic) plus one elective; in S3 and S4 the 7 compulsory
 * subjects plus 1 or 2 electives. UNEB codes are left blank for the school to fill in: they are not in the research.
 */
export const LSC_CATALOGUE: CatalogueSubject[] = [
  { name: "English Language", code: "ENG", department: "Languages", lower: true, upper: true, group: null, aliases: ["english"] },
  { name: "Mathematics", code: "MTC", department: "Mathematics", lower: true, upper: true, group: null, aliases: ["maths", "math"] },
  { name: "Biology", code: "BIO", department: "Sciences", lower: true, upper: true, group: null },
  { name: "Chemistry", code: "CHE", department: "Sciences", lower: true, upper: true, group: null },
  { name: "Physics", code: "PHY", department: "Sciences", lower: true, upper: true, group: null },
  { name: "Geography", code: "GEO", department: "Humanities", lower: true, upper: true, group: null },
  { name: "History and Political Education", code: "HPE", department: "Humanities", lower: true, upper: true, group: null, aliases: ["history"] },
  { name: "Kiswahili", code: "KIS", department: "Languages", lower: true, upper: false, group: "language" },
  { name: "Physical Education", code: "PE", department: "Practical subjects", lower: true, upper: false, group: "practical" },
  { name: "Entrepreneurship", code: "ENT", department: "Practical subjects", lower: true, upper: false, group: "practical" },
  { name: "Christian Religious Education", code: "CRE", department: "Humanities", lower: false, upper: false, group: "religious", aliases: ["cre"] },
  { name: "Islamic Religious Education", code: "IRE", department: "Humanities", lower: false, upper: false, group: "religious", aliases: ["ire"] },
  { name: "General Science", code: "GSC", department: "Sciences", lower: false, upper: false, group: null },
  { name: "Agriculture", code: "AGR", department: "Practical subjects", lower: false, upper: false, group: "practical" },
  { name: "Art and Design", code: "ART", department: "Practical subjects", lower: false, upper: false, group: "practical", aliases: ["fine art", "art"] },
  { name: "Information and Communication Technology", code: "ICT", department: "Practical subjects", lower: false, upper: false, group: "practical", aliases: ["ict", "computer studies"] },
  { name: "Nutrition and Food Technology", code: "NFT", department: "Practical subjects", lower: false, upper: false, group: "practical" },
  { name: "Performing Arts", code: "PFA", department: "Practical subjects", lower: false, upper: false, group: "practical", aliases: ["music"] },
  { name: "Technology and Design", code: "TD", department: "Practical subjects", lower: false, upper: false, group: "practical" },
  { name: "Literature in English", code: "LEN", department: "Languages", lower: false, upper: false, group: "language", aliases: ["literature"] },
  { name: "French", code: "FRE", department: "Languages", lower: false, upper: false, group: "language" },
  { name: "Arabic", code: "ARB", department: "Languages", lower: false, upper: false, group: "language" },
  { name: "Local language", code: "LOC", department: "Languages", lower: false, upper: false, group: "language", aliases: ["luganda", "runyankore-rukiga", "lusoga", "ateso", "lugbarati", "acholi", "leb lango"] },
];

const norm = (x: string) => x.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();

export function catalogueMatch(name: string): CatalogueSubject | null {
  const n = norm(name);
  return LSC_CATALOGUE.find((c) => norm(c.name) === n || (c.aliases ?? []).some((a) => norm(a) === n)) ?? null;
}

type Existing = { id: string; name: string; code: string; stages: string[] };
export type CatalogueFields = { lscCompulsoryLower: boolean; lscCompulsoryUpper: boolean; lscElectiveGroup: ElectiveGroup | null };
export type CataloguePlan = {
  update: ({ id: string; stages: string[] } & CatalogueFields)[];
  insert: ({ name: string; code: string; department: string; category: "core" | "elective"; stages: string[] } & CatalogueFields)[];
};

const fieldsOf = (c: CatalogueSubject): CatalogueFields => ({ lscCompulsoryLower: c.lower, lscCompulsoryUpper: c.upper, lscElectiveGroup: c.upper ? null : c.group });

/**
 * Bring a school's subjects in line with the NCDC list: subjects it already has (matched by name) get the compulsory
 * and elective-group fields and are offered at O-Level; missing ones are added. Codes already used get a number.
 * Nothing is removed and names, codes and departments the school chose are kept.
 */
export function cataloguePlan(existing: Existing[]): CataloguePlan {
  const plan: CataloguePlan = { update: [], insert: [] };
  const codes = new Set(existing.map((e) => e.code.toUpperCase()));
  const matched = new Set<string>();
  for (const e of existing) {
    const c = catalogueMatch(e.name);
    if (!c || matched.has(c.name)) continue;
    matched.add(c.name);
    const stages = e.stages.length === 0 || e.stages.includes("lower_secondary") ? e.stages : [...e.stages, "lower_secondary"];
    plan.update.push({ id: e.id, stages, ...fieldsOf(c) });
  }
  for (const c of LSC_CATALOGUE) {
    if (matched.has(c.name)) continue;
    let code = c.code;
    for (let n = 2; codes.has(code.toUpperCase()); n++) code = `${c.code}${n}`;
    codes.add(code.toUpperCase());
    plan.insert.push({ name: c.name, code, department: c.department, category: c.lower || c.upper ? "core" : "elective", stages: ["lower_secondary"], ...fieldsOf(c) });
  }
  return plan;
}

/* Identifiers are checked by the Zod schema `identifier` in brain/src/schemas.ts. */

/** A learner's UNEB index number starts with the school's (or campus's) centre number when both are known. */
export function indexMatchesCentre(indexNo: string | null, centreNo: string | null): boolean {
  if (!indexNo || !centreNo) return true;
  return indexNo.startsWith(centreNo);
}

/* Elective registration for S3 and S4 (curriculum step 2). */
export type ElectiveSubject = { id: string; name: string; lscCompulsoryUpper: boolean; lscElectiveGroup: string | null };

/**
 * A learner in S3 or S4 takes the compulsory subjects plus 1 or 2 electives (8 or 9 subjects for UNEB). No choice at all
 * clears the registration. A total other than 8 or 9 is allowed with a warning, because a school's compulsory list may differ.
 */
export function electiveCheck(chosen: ElectiveSubject[], compulsoryCount: number): { error?: string; warning?: string } {
  const wrong = chosen.filter((c) => c.lscCompulsoryUpper || !c.lscElectiveGroup);
  if (wrong.length) return { error: `${wrong.map((w) => w.name).join(", ")} ${wrong.length > 1 ? "are" : "is"} not an S3 and S4 elective. Set its elective group on the Curriculum page first.` };
  if (chosen.length > 2) return { error: "Choose at most 2 electives." };
  const total = compulsoryCount + chosen.length;
  if (chosen.length && (total < 8 || total > 9)) return { warning: `That makes ${total} subjects; UNEB expects 8 or 9.` };
  return {};
}

/** O-Level levels in order; the last one (S4) is the exam year, where a change of elective needs an admin and a reason. */
export function isExamYear(levelId: string, oLevels: { id: string; sortOrder: number }[]): boolean {
  const sorted = [...oLevels].sort((a, b) => a.sortOrder - b.sortOrder);
  return sorted.length > 0 && sorted[sorted.length - 1].id === levelId;
}

/** S3 and S4: the last two O-Level levels. */
export function electiveLevels<T extends { id: string; sortOrder: number }>(oLevels: T[]): T[] {
  return [...oLevels].sort((a, b) => a.sortOrder - b.sortOrder).slice(-2);
}
