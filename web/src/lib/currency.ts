/* Countries and currencies a school can run in (C-EDU-080). Pure: no database here.
   Money is always kept in whole units of the school's own currency. EDUCOM's own billing stays in UGX.
   Curriculum, national exams, PAYE/NSSF and URA withholding tax are Uganda's for now: a school in another country
   gets its own currency and phone numbers, and keeps the Ugandan academic set-up until those are built. */

export type Country = { code: string; name: string; currency: string; currencyName: string; dial: string; mobileDigits: number };

export const COUNTRIES: Country[] = [
  { code: "UG", name: "Uganda", currency: "UGX", currencyName: "Ugandan shilling", dial: "256", mobileDigits: 9 },
  { code: "KE", name: "Kenya", currency: "KES", currencyName: "Kenyan shilling", dial: "254", mobileDigits: 9 },
  { code: "TZ", name: "Tanzania", currency: "TZS", currencyName: "Tanzanian shilling", dial: "255", mobileDigits: 9 },
  { code: "RW", name: "Rwanda", currency: "RWF", currencyName: "Rwandan franc", dial: "250", mobileDigits: 9 },
  { code: "BI", name: "Burundi", currency: "BIF", currencyName: "Burundian franc", dial: "257", mobileDigits: 8 },
  { code: "SS", name: "South Sudan", currency: "SSP", currencyName: "South Sudanese pound", dial: "211", mobileDigits: 9 },
];

export const COUNTRY_CODES = COUNTRIES.map((c) => c.code) as [string, ...string[]];
export const CURRENCY_CODES = COUNTRIES.map((c) => c.currency);

export const countryOf = (code: string): Country | undefined => COUNTRIES.find((c) => c.code === code);
/** The currency a school in this country uses. Unknown countries fall back to UGX, the platform's own. */
export const currencyOf = (country: string): string => countryOf(country)?.currency ?? "UGX";

/** Uganda's statutory payroll (PAYE, NSSF) and URA withholding apply only to Ugandan schools. */
export const ugandanTax = (country: string) => country === "UG";

/**
 * A mobile number in the school's country, as "+<dial><national>", or null when it is not one.
 * Accepts "0772 123456", "772123456", "256772123456" and "+256 772-123456" for Uganda, and the same shapes elsewhere.
 */
export function normalisePhone(phone: string, country: string): string | null {
  const c = countryOf(country);
  if (!c) return null;
  let d = phone.replace(/[\s\-().]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  if (!/^\d+$/.test(d)) return null;
  if (d.startsWith(c.dial) && d.length === c.dial.length + c.mobileDigits) d = d.slice(c.dial.length);
  else if (d.startsWith("0") && d.length === c.mobileDigits + 1) d = d.slice(1);
  if (d.length !== c.mobileDigits || d.startsWith("0")) return null;
  return `+${c.dial}${d}`;
}

export const phoneHint = (country: string) => {
  const c = countryOf(country);
  return c ? `Enter a mobile number in ${c.name} (+${c.dial})` : "Enter a mobile number";
};

/** Reference rates set by a System Master: how many UGX one unit of each currency is worth. UGX is always 1. */
export type FxRates = { rates: Record<string, number>; setOn: string | null };

export function fxRates(v: unknown): FxRates {
  const o = (v ?? {}) as { rates?: Record<string, unknown>; setOn?: unknown };
  const rates: Record<string, number> = {};
  for (const code of CURRENCY_CODES) {
    if (code === "UGX") continue;
    const n = Number(o.rates?.[code]);
    if (Number.isFinite(n) && n > 0 && n <= 1_000_000) rates[code] = n;
  }
  return { rates, setOn: typeof o.setOn === "string" ? o.setOn : null };
}

/** An amount in UGX, or null when no rate is set for its currency. */
export function toUgx(amount: number, currency: string, fx: FxRates): number | null {
  if (currency === "UGX") return amount;
  const r = fx.rates[currency];
  return r ? Math.round(amount * r) : null;
}

/** Selling across schools only happens between schools that keep money in the same currency. */
export const sameCurrency = (a: string, b: string) => a === b;

/**
 * Whether a school may still change its country and currency. Once money has been recorded in one currency, changing
 * it would make every old amount wrong, so the change is refused.
 */
export function countryChangeRefusal(v: { from: string; to: string; moneyRecords: number }): string | null {
  if (!countryOf(v.to)) return "Pick a country from the list.";
  if (v.from === v.to) return "That is already the school's country.";
  if (v.moneyRecords > 0) return "The school has already recorded money in its currency, so its country and currency can no longer change.";
  return null;
}
