import type { Locale } from "@/lib/i18n-dict";
import { dateLocale } from "@/lib/i18n-format";

/** "3 Feb 2027" or "3 Feb 2027 – 5 Feb 2027" in the reader's language. */
export function dayText(locale: Locale, from: string, to: string) {
  const f = new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const d = (x: string) => new Date(`${x}T00:00:00Z`);
  return from === to ? f.format(d(from)) : f.formatRange(d(from), d(to));
}
