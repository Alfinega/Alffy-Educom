/* School events calendar (C-EDU-014). Pure date rules, unit-tested without a database. Dates are Kampala calendar days (YYYY-MM-DD). */

export type Repeat = "none" | "weekly" | "monthly";
export type EventDates = { startsAt: Date; repeat: Repeat; repeatUntil: string | null; cancelledAt?: Date | null };

const TZ = "Africa/Kampala";

/** The Kampala calendar day of an instant, as YYYY-MM-DD. */
export function kampalaDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** The Kampala clock time of an instant, as HH:MM. */
export function kampalaTime(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

/** Kampala is UTC+3 all year (no daylight saving), so a local date and time converts by a fixed offset. */
export function fromKampala(day: string, time = "00:00"): Date {
  return new Date(`${day}T${time}:00+03:00`);
}

function parts(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return { y, m, d };
}
function fmt(y: number, m: number, d: number) {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
export function addDays(day: string, n: number): string {
  const { y, m, d } = parts(day);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * The days an event happens on between from and to (both inclusive). A weekly event repeats on the same weekday;
 * a monthly one on the same day of the month, skipping months too short to have that day (a 31st doesn't move to the 30th).
 * Repeats stop at repeatUntil when set, and never run more than two years. A cancelled event has no days.
 */
export function occurrences(ev: EventDates, from: string, to: string): string[] {
  if (ev.cancelledAt) return [];
  const first = kampalaDay(ev.startsAt);
  const out: string[] = [];
  const inRange = (day: string) => day >= from && day <= to;
  if (ev.repeat === "none") return inRange(first) ? [first] : [];
  const hardStop = addDays(first, 731);
  const until = ev.repeatUntil && ev.repeatUntil < hardStop ? ev.repeatUntil : hardStop;
  const last = until < to ? until : to;
  if (ev.repeat === "weekly") {
    for (let day = first; day <= last; day = addDays(day, 7)) if (day >= from) out.push(day);
    return out;
  }
  const { y, m, d } = parts(first);
  for (let i = 0; ; i++) {
    const mm = ((m - 1 + i) % 12) + 1;
    const yy = y + Math.floor((m - 1 + i) / 12);
    const firstOfMonth = fmt(yy, mm, 1);
    if (firstOfMonth > last) break;
    if (d > daysInMonth(yy, mm)) continue;
    const day = fmt(yy, mm, d);
    if (day >= from && day <= last) out.push(day);
  }
  return out;
}

/** Weeks (Monday first) covering a month, each a list of seven days; days outside the month are included to fill the weeks. */
export function monthGrid(month: string): string[][] {
  const [y, m] = month.split("-").map(Number);
  const first = fmt(y, m, 1);
  const weekday = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday = 0
  let day = addDays(first, -weekday);
  const lastDay = fmt(y, m, daysInMonth(y, m));
  const weeks: string[][] = [];
  while (day <= lastDay) {
    const w: string[] = [];
    for (let i = 0; i < 7; i++) { w.push(day); day = addDays(day, 1); }
    weeks.push(w);
  }
  return weeks;
}

/** A month value YYYY-MM moved by n months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** Reads ?m=YYYY-MM, falling back to the current Kampala month. */
export function monthParam(v: string | undefined, now = new Date()): string {
  return v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : kampalaDay(now).slice(0, 7);
}

/** What a viewer may see: everything (within their campuses), or their groups, their classes and their classes' campuses. */
export type EventScope =
  | { kind: "staff"; campuses: string[] | null }
  | { kind: "family"; groups: string[]; streamIds: string[]; campuses: string[] };

/** Whether a viewer sees an event. An event for one campus reaches only people of that campus; a blank campus reaches everyone. */
export function eventVisible(ev: { audience: string; streamId: string | null; campusId: string | null }, scope: EventScope): boolean {
  if (scope.kind === "staff") return ev.campusId === null || scope.campuses === null || scope.campuses.includes(ev.campusId);
  if (ev.campusId !== null && !scope.campuses.includes(ev.campusId)) return false;
  if (ev.audience === "stream") return !!ev.streamId && scope.streamIds.includes(ev.streamId);
  return scope.groups.includes(ev.audience);
}

/** RSVP counts for managers: yes, maybe, no. */
export function rsvpCounts(rows: { response: string }[]) {
  const c = { yes: 0, maybe: 0, no: 0 };
  for (const r of rows) if (r.response === "yes" || r.response === "maybe" || r.response === "no") c[r.response]++;
  return c;
}
