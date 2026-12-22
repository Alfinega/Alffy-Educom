"use client";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LANG_COOKIE, LOCALES, type Locale } from "@/lib/i18n-dict";
import { setLanguage } from "@/app/(app)/language-action";

/** Language for EDUCOM's screens (C-EDU-087). Saved on the account and on this device. */
export function LanguagePicker({ locale, saved, hasCookie, label }: { locale: Locale; saved: Locale | null; hasCookie: boolean; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // The person chose a language on another device: use it here too.
  useEffect(() => {
    if (!hasCookie && saved && saved !== locale) { document.cookie = `${LANG_COOKIE}=${saved}; path=/; max-age=31536000; samesite=lax`; router.refresh(); }
  }, [hasCookie, saved, locale, router]);
  return (
    <label className="flex items-center gap-2 text-xs text-stone-600" data-testid="language-picker">{label}
      <select className="input w-auto py-1 text-xs" value={locale} disabled={pending} onChange={(e) => { const v = e.target.value; start(async () => { await setLanguage(v); router.refresh(); }); }}>
        {LOCALES.map((l) => <option key={l.code} value={l.code} lang={l.code} dir={l.dir}>{l.name}</option>)}
      </select>
    </label>
  );
}
