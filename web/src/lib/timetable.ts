/** Pure timetable helpers, shared by the server action and tests. */

export type Slot = { id?: string; streamId: string; teacherId: string | null; room: string | null; day: number; period: number };

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;

export const defaultTimetable = { periodsPerDay: 8, startTime: "08:00", periodMinutes: 40 };

/** Reasons a new slot can't go in. Empty array = no clash. Slots passed must be from the same term. */
export function clashes(existing: Slot[], next: Slot): string[] {
  const same = existing.filter((x) => x.day === next.day && x.period === next.period && (!next.id || x.id !== next.id));
  const out: string[] = [];
  if (same.some((x) => x.streamId === next.streamId)) out.push("This class already has a lesson in that period.");
  if (next.teacherId && same.some((x) => x.teacherId === next.teacherId)) out.push("That teacher is already teaching another class in that period.");
  const room = next.room?.trim().toLowerCase();
  if (room && same.some((x) => x.room?.trim().toLowerCase() === room)) out.push("That room is already booked in that period.");
  return out;
}

/** Clock time a period starts, e.g. period 3 with 40-minute periods from 08:00 → "09:20". Breaks are not modelled. */
export function periodTime(period: number, cfg = defaultTimetable): string {
  const [h, m] = cfg.startTime.split(":").map(Number);
  const mins = h * 60 + m + (period - 1) * cfg.periodMinutes;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

/** ISO weekday 1–5 for a yyyy-mm-dd date, or 0 for a weekend. */
export function schoolDay(iso: string): number {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d >= 1 && d <= 5 ? d : 0;
}

export type Demand = { subjectId: string; teacherId: string | null; perWeek: number };

/**
 * Greedy auto-scheduler for one class. Spreads each subject across the week (at most one lesson per subject
 * per day until every day has one), never double-books the class or a teacher. Returns the slots it could
 * place and the lessons it could not.
 */
export function autoSchedule(others: Slot[], streamId: string, demands: Demand[], periodsPerDay: number) {
  const placed: (Slot & { subjectId: string })[] = [];
  const unplaced: { subjectId: string; missing: number }[] = [];
  const taken = (day: number, period: number) => [...others, ...placed].filter((x) => x.day === day && x.period === period);
  // Hardest first: most lessons, then teachers who are busiest elsewhere.
  const order = [...demands].sort((a, b) => b.perWeek - a.perWeek || others.filter((o) => o.teacherId === b.teacherId).length - others.filter((o) => o.teacherId === a.teacherId).length);
  for (const d of order) {
    let left = d.perWeek;
    for (let round = 0; left > 0 && round < periodsPerDay; round++) {
      for (let day = 1; day <= 5 && left > 0; day++) {
        const already = placed.filter((p) => p.subjectId === d.subjectId && p.day === day).length;
        if (already > round) continue;
        // Prefer mornings for the first lesson of a subject in a day; rotate the start so subjects don't stack.
        for (let k = 0; k < periodsPerDay; k++) {
          const period = ((k + day + d.subjectId.charCodeAt(0)) % periodsPerDay) + 1;
          const slot = { streamId, teacherId: d.teacherId, room: null, day, period, subjectId: d.subjectId };
          if (!clashes(taken(day, period), slot).length) { placed.push(slot); left--; break; }
        }
      }
    }
    if (left > 0) unplaced.push({ subjectId: d.subjectId, missing: left });
  }
  return { placed, unplaced };
}
