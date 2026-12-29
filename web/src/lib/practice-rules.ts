/* Subject practice (C-EDU-118). Pure rules, shared by the server, the pages and the tests; no database here. */

/** A question gives points once. Right the first time gives more than right after a miss, when the answer has been shown. */
export const FIRST_TRY = 10;
export const LATER_TRY = 5;
export const practicePoints = (correct: boolean, triedBefore: boolean) => (!correct ? 0 : triedBefore ? LATER_TRY : FIRST_TRY);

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

/** Questions answered right for the first time in each of the last months, oldest first. */
export function monthlySolved(solves: { solvedAt: Date }[], today: string, months = 6) {
  const [y, m] = today.split("-").map(Number);
  const rows = Array.from({ length: months }, (_, i) => ({ month: new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1)).toISOString().slice(0, 7), solved: 0 }));
  const by = new Map(rows.map((r) => [r.month, r]));
  for (const x of solves) { const r = by.get(kampalaDay(x.solvedAt).slice(0, 7)); if (r) r.solved++; }
  return rows;
}
