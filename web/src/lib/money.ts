/** Whole amounts in a school's currency (C-EDU-080). EDUCOM's own billing stays in UGX. */
export const formatMoney = (n: number, currency: string = "UGX") =>
  new Intl.NumberFormat("en-UG", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
/** The original name, kept: with no currency it formats UGX. */
export const formatUGX = formatMoney;

/** Next working day (Mon–Fri) `days` working days after `from`. Public holidays are not yet modelled. */
export function addWorkingDays(from: Date, days: number): Date {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d;
}

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
/** Amounts in several currencies, added up per currency: "UGX 1,200,000 + KES 30,000". Never converted. */
export function moneyByCurrency(rows: { amount: number; currency: string }[]): string {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.currency, (by.get(r.currency) ?? 0) + r.amount);
  if (!by.size) return formatMoney(0);
  return [...by].sort(([a], [b]) => (a === "UGX" ? -1 : b === "UGX" ? 1 : a.localeCompare(b))).map(([c, n]) => formatMoney(n, c)).join(" + ");
}
