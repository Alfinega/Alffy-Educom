/* Tax rules (C-EDU-045). Pure functions, no database, so tests can run them.
   EDUCOM does not assert tax law: rates and thresholds are what the school (or EDUCOM's own VAT settings) enter, and both
   start switched off. The school confirms the figures with URA or its accountant. */

/** Withholding tax that a school deducts from a supplier's payment and pays to URA itself. rate 0 = switched off. */
export type WhtSettings = { rate: number; threshold: number; tin: string | null };
export const DEFAULT_WHT: WhtSettings = { rate: 0, threshold: 0, tin: null };

export function whtSettings(v: { rate?: unknown; threshold?: unknown; tin?: unknown } | null | undefined): WhtSettings {
  const rate = Number(v?.rate);
  const threshold = Number(v?.threshold);
  return {
    rate: Number.isFinite(rate) ? Math.min(30, Math.max(0, Math.round(rate * 100) / 100)) : 0,
    threshold: Number.isFinite(threshold) ? Math.max(0, Math.round(threshold)) : 0,
    tin: typeof v?.tin === "string" && v.tin.trim() ? v.tin.trim() : null,
  };
}

/** How much of a payment to a supplier is withheld. Nothing when it is switched off, the supplier is exempt, or the
 *  payment is below the school's threshold. The supplier gets the rest; the withheld part is owed to URA. */
export function withholding(amount: number, st: WhtSettings, exempt: boolean): { rate: number; withheld: number; net: number } {
  if (st.rate <= 0 || exempt || amount < st.threshold) return { rate: 0, withheld: 0, net: amount };
  const withheld = Math.round((amount * st.rate) / 100);
  return { rate: st.rate, withheld, net: amount - withheld };
}

/** "2026-12" for a date written 2026-12-05. */
export const monthOf = (isoDate: string) => isoDate.slice(0, 7);

/** "December 2026" for "2026-12". */
export function longMonth(ym: string, loc = "en-GB") {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(loc, { month: "long", year: "numeric", timeZone: "UTC" });
}

/** First and last day of a month, for a date range in SQL. */
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

export const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** Totals by month, newest first, for a list of taxed rows. */
export function byMonth<T extends { month: string }>(rows: T[], pick: (r: T) => { gross: number; tax: number }) {
  const m = new Map<string, { month: string; count: number; gross: number; tax: number }>();
  for (const r of rows) {
    const a = m.get(r.month) ?? { month: r.month, count: 0, gross: 0, tax: 0 };
    const p = pick(r);
    a.count += 1; a.gross += p.gross; a.tax += p.tax;
    m.set(r.month, a);
  }
  return [...m.values()].sort((a, b) => b.month.localeCompare(a.month));
}
