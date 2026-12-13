/** Pure helpers for the analytics page (unit-tested). */

export const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);

/** Attendance rate: present or late, out of every mark except "excused" (an excused day doesn't count against anyone). */
export function attendanceRate(rows: { status: string; n: number }[]): { rate: number | null; marked: number } {
  let on = 0, counted = 0;
  for (const r of rows) {
    if (r.status === "excused") continue;
    counted += r.n;
    if (r.status === "present" || r.status === "late") on += r.n;
  }
  return { rate: counted ? pct(on, counted) : null, marked: counted };
}

/** The last `days` calendar dates ending at `today` (YYYY-MM-DD), oldest first, skipping Saturdays and Sundays. */
export function schoolDays(today: string, days: number): string[] {
  const out: string[] = [];
  const d = new Date(`${today}T12:00:00Z`);
  while (out.length < days) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) out.unshift(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

export const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
