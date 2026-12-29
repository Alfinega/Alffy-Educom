/* Coding practice (C-EDU-112). Pure rules, shared by the server, the browser and the tests; no database here.
   The judging, points and streak rules come from the owner's Innovation Club. */

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const LANGUAGES = ["python", "javascript"] as const;
export type Language = (typeof LANGUAGES)[number];
export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
export const LANGUAGE_LABEL: Record<Language, string> = { python: "Python", javascript: "JavaScript" };
/** Points for the first correct answer. Trying again costs nothing, because that is how code gets written. */
export const POINTS: Record<Difficulty, number> = { easy: 10, medium: 20, hard: 30 };

/** One check. In a program (Python with no function name) args holds one text: the lines input() reads. */
export type Case = { args: unknown[]; expected: unknown; hidden?: boolean };
export type Challenge = {
  slug: string; title: string; language: Language; difficulty: Difficulty; prompt: string;
  /** Empty: the answer is a whole Python program. Otherwise the student writes this function. */
  functionName: string; starterCode: string; cases: Case[]; explanation: string;
};

export const MAX_CODE = 20_000;
export const MAX_CASES = 10;
export const TRIES_A_MINUTE = 15;
export const isProgram = (c: { language: string; functionName: string }) => c.language === "python" && !c.functionName;

/** shown is how the student's own language writes the value, when that differs from JSON. */
export type RunOutput = { value?: unknown; error?: string; shown?: string };

export function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number") return a === b || Math.abs(a - b) < 1e-9;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((k) => Object.hasOwn(b, k) && sameValue((a as never)[k], (b as never)[k]));
}

/** Printed answers match when each line does. Spaces at the end of a line and empty lines at the end don't count. */
const printed = (text: unknown) => String(text ?? "").split("\n").map((l) => l.trimEnd()).join("\n").trimEnd();
export const sameOutput = (a: unknown, b: unknown) => printed(a) === printed(b);
const squeezed = (text: unknown) => printed(text).toLowerCase().replace(/\s+/g, "");
const decimals = (text: string) => text.split(".")[1]?.length ?? 0;

/** What is wrong when a printed answer is almost right in a way that is hard to see: only letters or spaces, or decimal places. */
export function closeHint(got: unknown, wanted: unknown): "case" | "decimals" | null {
  if (sameOutput(got, wanted)) return null;
  if (squeezed(got) === squeezed(wanted)) return "case";
  const a = printed(got).split(/\s+/), b = printed(wanted).split(/\s+/);
  const number = /^-?\d+(\.\d+)?$/;
  const close = a.length === b.length && a.every((x, i) => x === b[i] || (number.test(x) && number.test(b[i]) && decimals(x) !== decimals(b[i]) && Number(Number(x).toFixed(decimals(b[i]))) === Number(b[i])));
  return close ? "decimals" : null;
}

/** Compares what the student's code gave with the answers held on the server. */
export function judge(cases: Case[], outputs: RunOutput[], program: boolean) {
  const same = program ? sameOutput : sameValue;
  return cases.map((c, i) => {
    const out = outputs[i];
    return { passed: Boolean(out) && !out.error && same(out.value, c.expected), hidden: Boolean(c.hidden) };
  });
}

/** What the browser may know of the checks: a hidden check's input (the code needs it to run) but never its answer. */
export const openCases = (cases: Case[]) => cases.map((c) => (c.hidden ? { args: c.args, hidden: true } : { args: c.args, hidden: false, expected: c.expected }));

/** Classmates see a learner's first name and one initial, never the full name. */
export function publicName(name: string) {
  const parts = name.trim().split(/\s+/);
  return parts.length < 2 ? parts[0] : `${parts[0]} ${[...parts[parts.length - 1]][0].toUpperCase()}.`;
}

export type Score = { id: string; points: number; solved: number; last: number };
/** Most points first; on a tie, whoever got there first. */
export function rankBoard<T extends Score>(rows: T[]) {
  const sorted = [...rows].sort((a, b) => b.points - a.points || a.last - b.last || a.id.localeCompare(b.id));
  let place = 0;
  return sorted.map((row, i) => {
    const prev = sorted[i - 1];
    if (!prev || prev.points !== row.points || prev.last !== row.last) place = i + 1;
    return { ...row, place };
  });
}

const DAY_MS = 86_400_000;
/** The day in Kampala (always UTC+3), as 2026-12-24. */
export const kampalaDay = (at: Date) => new Date(at.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const moveDay = (day: string, by: number) => new Date(Date.parse(day) + by * DAY_MS).toISOString().slice(0, 10);

/** Days in a row with some practice. A streak lives all through the next day, so yesterday's learner still has today to carry it on. */
export function streak(active: Iterable<string>, today: string) {
  const days = new Set(active);
  let now = 0;
  for (let d = days.has(today) ? today : moveDay(today, -1); days.has(d); d = moveDay(d, -1)) now++;
  let best = 0;
  for (const start of days) {
    if (days.has(moveDay(start, -1))) continue;
    let length = 1;
    while (days.has(moveDay(start, length))) length++;
    best = Math.max(best, length);
  }
  return { now, best, today: days.has(today) };
}

/** The first moment of this month in Kampala. */
export const monthStart = (today: string) => new Date(`${today.slice(0, 7)}-01T00:00:00+03:00`);

/** Challenges solved in each of the last months, oldest first. */
export function monthlySolved(solves: { solvedAt: Date }[], today: string, months = 6) {
  const [y, m] = today.split("-").map(Number);
  const rows = Array.from({ length: months }, (_, i) => ({ month: new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1)).toISOString().slice(0, 7), solved: 0 }));
  const by = new Map(rows.map((r) => [r.month, r]));
  for (const x of solves) { const r = by.get(kampalaDay(x.solvedAt).slice(0, 7)); if (r) r.solved++; }
  return rows;
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;
/** Why a teacher's own challenge can't be saved, or null. */
export function challengeRefusal(v: { title: string; prompt: string; language: string; difficulty: string; functionName: string; starterCode: string; cases: Case[] }): string | null {
  if (v.title.trim().length < 3 || v.title.length > 80) return "Give the challenge a title of 3 to 80 characters.";
  if (v.prompt.trim().length < 10 || v.prompt.length > 4000) return "Explain the task in 10 to 4,000 characters.";
  if (!(LANGUAGES as readonly string[]).includes(v.language)) return "Choose Python or JavaScript.";
  if (!(DIFFICULTIES as readonly string[]).includes(v.difficulty)) return "Choose easy, medium or hard.";
  if (v.functionName && !NAME.test(v.functionName)) return "A function name has letters, numbers and _ only.";
  if (v.language === "javascript" && !v.functionName) return "A JavaScript challenge needs the name of the function to write.";
  if (v.starterCode.length > 4000) return "Keep the starting code under 4,000 characters.";
  if (v.cases.length < 2 || v.cases.length > MAX_CASES) return `Add 2 to ${MAX_CASES} checks.`;
  if (!v.cases.some((c) => !c.hidden)) return "Leave at least one check open, so students can see what is expected.";
  const program = isProgram(v);
  if (program && v.cases.some((c) => c.args.length !== 1 || typeof c.args[0] !== "string" || typeof c.expected !== "string" || !c.expected.trim())) return "Each check needs what the program should print.";
  if (JSON.stringify(v.cases).length > 20_000) return "The checks are too long. Use shorter inputs.";
  return null;
}

/** A check typed in the form for a function: its inputs as a JSON list and its answer as JSON. */
export function parseFunctionCase(args: string, expected: string): Case | null {
  try {
    const a = JSON.parse(`[${args.trim()}]`);
    return Array.isArray(a) ? { args: a, expected: JSON.parse(expected.trim()) } : null;
  } catch { return null; }
}
