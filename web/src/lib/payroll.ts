/**
 * Uganda payroll maths. Amounts are whole UGX.
 * ASSUMPTION to confirm with URA/an accountant: resident monthly PAYE bands from 1 July 2026
 * (Income Tax (Amendment) Act 2026): nil to 335,000; 20% to 410,000; 15,000 + 25% to 485,000;
 * 33,750 + 30% above; plus 10% of income above 10,000,000. NSSF 5% employee + 10% employer on gross.
 * Bands live here as data so a school (or a future law change) only edits the table.
 */
export type Band = { from: number; rate: number };
export const PAYE_2026: Band[] = [
  { from: 0, rate: 0 },
  { from: 335_000, rate: 0.2 },
  { from: 410_000, rate: 0.25 },
  { from: 485_000, rate: 0.3 },
];
export const PAYE_SURCHARGE = { above: 10_000_000, rate: 0.1 };
export const NSSF = { employee: 0.05, employer: 0.1 };

export function paye(gross: number, bands: Band[] = PAYE_2026, surcharge = PAYE_SURCHARGE): number {
  let tax = 0;
  for (let i = 0; i < bands.length; i++) {
    const lo = bands[i].from, hi = bands[i + 1]?.from ?? Infinity;
    if (gross > lo) tax += (Math.min(gross, hi) - lo) * bands[i].rate;
  }
  if (gross > surcharge.above) tax += (gross - surcharge.above) * surcharge.rate;
  return Math.round(tax);
}

export type PayInput = { basic: number; allowances: { name: string; amount: number }[]; deductions: { name: string; amount: number }[]; unpaidLeaveDays?: number; workingDays?: number; statutory?: boolean };

export function payslip(p: PayInput) {
  const unpaid = p.unpaidLeaveDays ? Math.round((p.basic / (p.workingDays ?? 22)) * p.unpaidLeaveDays) : 0;
  const gross = p.basic + p.allowances.reduce((a, x) => a + x.amount, 0) - unpaid;
  // Uganda's PAYE and NSSF apply only to Ugandan schools (C-EDU-080); elsewhere the school adds its own as deductions.
  const statutory = p.statutory ?? true;
  const tax = statutory ? paye(gross) : 0;
  const nssfEmployee = statutory ? Math.round(gross * NSSF.employee) : 0;
  const nssfEmployer = statutory ? Math.round(gross * NSSF.employer) : 0;
  const other = p.deductions.reduce((a, x) => a + x.amount, 0);
  return { gross, paye: tax, nssfEmployee, nssfEmployer, unpaid, other, net: gross - tax - nssfEmployee - other };
}

/** Working days (Mon–Fri) between two ISO dates inclusive. Public holidays are not excluded (assumption). */
export function workingDays(from: string, to: string): number {
  let n = 0;
  const d = new Date(`${from}T12:00:00Z`), end = new Date(`${to}T12:00:00Z`);
  for (; d <= end; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6 !== 0) n++;
  return n;
}

/** Library fine for a late return. ASSUMPTION: UGX 500 per calendar day late, capped at 20,000. */
export function libraryFine(dueOn: string, returnedOn: string, perDay = 500, cap = 20_000): number {
  const days = Math.round((Date.parse(returnedOn) - Date.parse(dueOn)) / 86_400_000);
  return days > 0 ? Math.min(cap, days * perDay) : 0;
}
