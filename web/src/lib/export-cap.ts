/* Data protection controls (C-EDU-030): a cap on how many personal-data downloads one person makes in a day.
   Pure rules, unit-tested without a database. */

/** Downloads that carry personal data (names, marks, salaries). Each one is already written to the audit log. */
export const PERSONAL_EXPORTS = ["uneb.export", "payroll.export"] as const;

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
