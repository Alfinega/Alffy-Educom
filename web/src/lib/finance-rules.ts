/* Finance reports and expenses (C-EDU-041): pure rules, tested without a database. */

export const EXPENSE_CATEGORIES = ["Salaries and wages", "Food and kitchen", "Utilities", "Repairs and maintenance", "Teaching materials", "Transport and fuel", "Exams and assessment", "Rent", "Taxes and fees", "Other"] as const;

/** "2026-12" for a date, in Kampala time. */
export const monthKey = (d: Date | string) => (typeof d === "string" ? d.slice(0, 7) : new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 7));

/** The 12 months ending with the month of `today` (YYYY-MM-DD), oldest first. */
export function lastMonths(today: string, n = 12): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const t = y * 12 + (m - 1) - (n - 1 - i);
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  });
}

export const monthLabel = (k: string, loc = "en-GB") => new Date(`${k}-15T12:00:00+03:00`).toLocaleDateString(loc, { month: "short", year: "2-digit", timeZone: "Africa/Kampala" });

/** Share of what was due that came in, as a whole percent; null when nothing was due. */
export const collectionRate = (collected: number, due: number) => (due > 0 ? Math.round((Math.min(collected, due) / due) * 100) : null);

/** Sums amounts into named groups, largest first. */
export function groupTotals<T>(rows: T[], key: (r: T) => string, amount: (r: T) => number) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + amount(r));
  return [...m.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total);
}
