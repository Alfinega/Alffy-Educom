/* Data protection controls (C-EDU-030): a cap on how many personal-data downloads one person makes in a day.
   Pure rules, unit-tested without a database. */

/** Downloads that carry personal data (names, marks, salaries). Each one is already written to the audit log. */
<<<<<<< HEAD
export const PERSONAL_EXPORTS = ["uneb.export", "payroll.export", "reports.pdf", "audit.export"] as const;
=======
export const PERSONAL_EXPORTS = ["uneb.export", "payroll.export", "reports.pdf"] as const;
>>>>>>> origin/alffy

export const DEFAULT_EXPORTS_PER_DAY = 20;

/** The school's cap, or the default when the school hasn't set one. Always between 1 and 500. */
export function exportCap(setting: number | null | undefined): number {
  const n = Number.isInteger(setting) ? (setting as number) : DEFAULT_EXPORTS_PER_DAY;
  return Math.min(500, Math.max(1, n));
}

/** Whether one more download is allowed after `done` in the last 24 hours. */
export function exportAllowed(done: number, cap: number): boolean {
  return done < cap;
}

/* Records cap (C-EDU-033, spec 6.2): at most this many personal records leave EDUCOM per person, or per API key, in an
   hour, counted across downloads and API lists. The school can lower or raise it within the bounds. */
export const DEFAULT_RECORDS_PER_HOUR = 1000;

export function recordCap(setting: number | null | undefined): number {
  const n = Number.isInteger(setting) ? (setting as number) : DEFAULT_RECORDS_PER_HOUR;
  return Math.min(100_000, Math.max(100, n));
}

/** Whether `adding` more records fit after `done` in the last hour. An empty result always fits. */
export function recordsAllowed(done: number, adding: number, cap: number): boolean {
  return adding <= 0 || done + adding <= cap;
}
