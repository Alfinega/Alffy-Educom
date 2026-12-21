/* Topics, competencies and learning outcomes from an Excel sheet (curriculum step 2). Pure: the layout, the template and
   the checks, so it is unit-tested. One row per learning outcome; the topic columns repeat on each of its rows. */

export const OUTCOME_KINDS = ["k", "u", "s", "v", "gs"] as const;
export type OutcomeKind = (typeof OUTCOME_KINDS)[number];
export const KIND_LABEL: Record<OutcomeKind, string> = { k: "Knowledge", u: "Understanding", s: "Skills", v: "Values", gs: "Generic skills" };

export const SHEET_COLUMNS = [
  "Subject code", "Class", "Term", "Theme", "Topic", "Competency", "Periods", "Sub-topic", "Learning outcome", "Outcome type",
] as const;

export const MAX_ROWS = 3000;
/** The template's example rows use this topic name; the import skips them. */
export const EXAMPLE_TOPIC = "Example topic";

export type Cell = string | number | boolean | Date | null | undefined;
export type SheetTopic = {
  subjectId: string; levelId: string; term: number; theme: string | null; title: string; competency: string; periods: number | null;
  outcomes: { subtopic: string | null; text: string; kinds: OutcomeKind[] }[];
  line: number;
};
export type SheetError = { line: number; message: string };

const str = (c: Cell) => (c == null ? "" : c instanceof Date ? c.toISOString().slice(0, 10) : String(c)).replace(/\s+/g, " ").trim();
const key = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim();

/** "k, u" or "K/U/GS" or "knowledge; skills" into tags. Unknown words are an error. */
export function parseKinds(raw: string): { kinds: OutcomeKind[]; bad: string[] } {
  const words = raw.toLowerCase().split(/[\s,;/|]+/).filter(Boolean);
  const byLabel = new Map<string, OutcomeKind>(OUTCOME_KINDS.map((k) => [KIND_LABEL[k].toLowerCase().replace(/\s+/g, ""), k]));
  const kinds = new Set<OutcomeKind>(), bad: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if ((OUTCOME_KINDS as readonly string[]).includes(w)) kinds.add(w as OutcomeKind);
    else if (w === "generic" && words[i + 1] === "skills") { kinds.add("gs"); i++; }
    else if (byLabel.has(w)) kinds.add(byLabel.get(w)!);
    else bad.push(w);
  }
  return { kinds: OUTCOME_KINDS.filter((k) => kinds.has(k)), bad };
}

/**
 * Reads the rows under the header. Subjects are matched by school code (or UNEB code), classes by level name (S1, "S 2").
 * Rows of the same subject, class, term and topic make one topic; its competency, theme and periods must agree.
 */
export function checkSheet(
  rows: Cell[][],
  subjects: { id: string; code: string; unebCode: string | null }[],
  levels: { id: string; name: string }[],
): { topics: SheetTopic[]; errors: SheetError[]; outcomeCount: number } {
  const errors: SheetError[] = [];
  const header = (rows[0] ?? []).map((c) => key(str(c)));
  const col = new Map<string, number>(SHEET_COLUMNS.map((c) => [c, header.indexOf(key(c))]));
  const missing = SHEET_COLUMNS.filter((c) => ["Subject code", "Class", "Term", "Topic", "Competency", "Learning outcome"].includes(c) && col.get(c)! < 0);
  if (missing.length) return { topics: [], errors: [{ line: 1, message: `The first row must have the column${missing.length > 1 ? "s" : ""} ${missing.join(", ")}. Download the template.` }], outcomeCount: 0 };
  const body = rows.slice(1);
  if (body.length > MAX_ROWS) return { topics: [], errors: [{ line: 1, message: `Up to ${MAX_ROWS} rows at a time. Split the file by subject.` }], outcomeCount: 0 };

  const bySubject = new Map<string, string>();
  for (const x of subjects) { bySubject.set(key(x.code), x.id); if (x.unebCode) bySubject.set(key(x.unebCode), x.id); }
  const byLevel = new Map(levels.map((l) => [key(l.name).replace(/\s/g, ""), l.id]));
  const topics = new Map<string, SheetTopic>();
  let outcomeCount = 0;

  body.forEach((row, i) => {
    const line = i + 2;
    const get = (c: (typeof SHEET_COLUMNS)[number]) => { const n = col.get(c)!; return n < 0 ? "" : str(row[n]); };
    if (row.every((c) => str(c) === "")) return; // blank row
    if (key(get("Topic")) === key(EXAMPLE_TOPIC)) return; // the template's example rows, if left in
    const problems: string[] = [];
    const subjectId = bySubject.get(key(get("Subject code")));
    if (!subjectId) problems.push(`no subject with the code "${get("Subject code")}"`);
    const levelId = byLevel.get(key(get("Class")).replace(/\s/g, ""));
    if (!levelId) problems.push(`no class level "${get("Class")}"`);
    const term = Number(get("Term").replace(/^term\s*/i, ""));
    if (![1, 2, 3].includes(term)) problems.push("term must be 1, 2 or 3");
    const title = get("Topic"), competency = get("Competency"), text = get("Learning outcome");
    if (!title) problems.push("the topic is empty");
    else if (title.length > 200) problems.push("the topic is longer than 200 characters");
    if (!competency) problems.push("the competency is empty");
    else if (competency.length > 1000) problems.push("the competency is longer than 1,000 characters");
    if (!text) problems.push("the learning outcome is empty");
    else if (text.length > 1000) problems.push("the learning outcome is longer than 1,000 characters");
    const periodsRaw = get("Periods");
    const periods = periodsRaw === "" ? null : Number(periodsRaw);
    if (periods != null && !(Number.isInteger(periods) && periods >= 1 && periods <= 200)) problems.push("periods must be a whole number from 1 to 200");
    const { kinds, bad } = parseKinds(get("Outcome type"));
    if (bad.length) problems.push(`unknown outcome type "${bad.join(", ")}" (use k, u, s, v, gs)`);
    if (problems.length) { errors.push({ line, message: problems.join("; ") }); return; }

    const theme = get("Theme") || null;
    const k = `${subjectId}|${levelId}|${term}|${key(title)}`;
    let t = topics.get(k);
    if (!t) {
      t = { subjectId: subjectId!, levelId: levelId!, term, theme, title, competency, periods, outcomes: [], line };
      topics.set(k, t);
    } else {
      if (t.competency !== competency) { errors.push({ line, message: `"${title}" has a different competency on line ${t.line}` }); return; }
      if ((theme && t.theme && theme !== t.theme) || (periods != null && t.periods != null && periods !== t.periods)) {
        errors.push({ line, message: `"${title}" has a different theme or periods on line ${t.line}` }); return;
      }
      t.theme ??= theme; t.periods ??= periods;
    }
    if (t.outcomes.some((o) => key(o.text) === key(text))) { errors.push({ line, message: `this learning outcome is already listed for "${title}"` }); return; }
    t.outcomes.push({ subtopic: get("Sub-topic") || null, text, kinds });
    outcomeCount++;
  });
  if (!topics.size && !errors.length) errors.push({ line: 2, message: "The sheet has no rows under the header." });
  return { topics: [...topics.values()], errors, outcomeCount };
}

/** The template: the header and two example rows (Entrepreneurship, from NCDC's syllabus layout; replace them). */
export function templateRows(example: { subjectCode: string; level: string }): (string | number)[][] {
  return [
    [...SHEET_COLUMNS],
    [example.subjectCode, example.level, 1, "Example theme", EXAMPLE_TOPIC, "The learner should be able to … (the topic's competency)", 8, "Example sub-topic", "Explain … (a learning outcome)", "k, u"],
    [example.subjectCode, example.level, 1, "Example theme", EXAMPLE_TOPIC, "The learner should be able to … (the topic's competency)", 8, "Example sub-topic", "Use … to … (another learning outcome)", "s, gs"],
  ];
}

/** Existing topics as sheet rows, so a school can download, edit in Excel and import again. */
export function exportRows(
  topics: { subjectCode: string; level: string; term: number; theme: string | null; title: string; competency: string; periods: number | null; outcomes: { subtopic: string | null; text: string; kinds: string[] }[] }[],
): (string | number)[][] {
  const out: (string | number)[][] = [[...SHEET_COLUMNS]];
  for (const t of topics) {
    for (const o of t.outcomes.length ? t.outcomes : [{ subtopic: null, text: "", kinds: [] }]) {
      out.push([t.subjectCode, t.level, t.term, t.theme ?? "", t.title, t.competency, t.periods ?? "", o.subtopic ?? "", o.text, o.kinds.join(", ")]);
    }
  }
  return out;
}
