import { columnKey, COURSEWORK, EXAM, ADMISSION, NAME } from "./marks-sheet";

/* Several weighted tests a term (C-EDU-122). Pure, so it is unit-tested. Tests make the coursework mark and nothing else:
   the exam, the coursework share, totals, grades and report cards all work as they did. */

export type ClassTest = { id: string; name: string; maxMark: number; weight: number; takenOn: string | null };
export type TestInput = { name: string; maxMark: number; weight: number; takenOn: string | null };

export const MAX_TESTS = 12;
export const SO_FAR = "Coursework so far";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Coursework out of 100 from a learner's test marks. A test with no mark is left out and its weight shared among the rest,
    so a learner who missed one isn't given a nought. A mark of 0 counts. */
export function courseworkFrom(tests: Pick<ClassTest, "id" | "maxMark" | "weight">[], marks: Record<string, number | null | undefined>): number | null {
  let got = 0, of = 0;
  for (const t of tests) {
    const m = marks[t.id];
    if (m == null || !t.maxMark || !t.weight) continue;
    got += (m / t.maxMark) * t.weight; of += t.weight;
  }
  return of ? round2((got / of) * 100) : null;
}

/** What each test counts for, in whole per cent of the coursework mark, when a learner sat them all. Always adds up to 100. */
export function shares(tests: Pick<ClassTest, "id" | "weight">[]): Map<string, number> {
  const sum = tests.reduce((a, t) => a + t.weight, 0);
  if (!sum) return new Map(tests.map((t) => [t.id, 0]));
  const raw = tests.map((t) => ({ id: t.id, v: (t.weight / sum) * 100 }));
  const out = new Map(raw.map((r) => [r.id, Math.floor(r.v)]));
  let left = 100 - [...out.values()].reduce((a, b) => a + b, 0);
  for (const r of [...raw].sort((a, b) => (b.v % 1) - (a.v % 1))) { if (!left) break; out.set(r.id, out.get(r.id)! + 1); left--; }
  return out;
}

const RESERVED = [COURSEWORK.label, EXAM.label, ADMISSION, NAME, "Student", "Learner", "Total", "Grade"].map(columnKey);

/** Why a test can't be saved, or null. `others` are the other tests on the same sheet. */
export function testProblem(v: TestInput, others: { name: string }[]): string | null {
  const name = v.name.trim();
  if (!name || !columnKey(name)) return "Give the test a name.";
  if (name.length > 40) return "Keep the name under 40 characters.";
  if (/[/\\\n]/.test(name)) return "A test's name can't have a slash in it.";
  if (RESERVED.includes(columnKey(name))) return "Choose another name. The mark sheet already uses that one.";
  if (others.some((o) => columnKey(o.name) === columnKey(name))) return `This sheet already has a test called ${name}.`;
  if (!Number.isInteger(v.maxMark) || v.maxMark < 1 || v.maxMark > 1000) return "A test is marked out of a whole number from 1 to 1,000.";
  if (!Number.isInteger(v.weight) || v.weight < 1 || v.weight > 100) return "A weight is a whole number from 1 to 100.";
  if (v.takenOn && !/^\d{4}-\d{2}-\d{2}$/.test(v.takenOn)) return "Enter a valid date.";
  return null;
}
