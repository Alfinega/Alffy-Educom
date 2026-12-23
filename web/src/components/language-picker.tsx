"use client";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LANG_COOKIE, LOCALES, type Locale } from "@/lib/i18n-dict";
import { setLanguage } from "@/app/language-action";

const setCookie = (v: string) => { document.cookie = `${LANG_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`; };

/** The language switcher in EDUCOM's navbars (C-EDU-087, C-EDU-093): the signed-in app, the public website and school
    websites. The choice is kept on this device (a cookie for this address) and, when signed in, on the account, so it
    follows the person to every screen, other devices and the API. */
export function LanguagePicker({ locale, saved = null, hasCookie = true, signedIn = false, label }: { locale: Locale; saved?: Locale | null; hasCookie?: boolean; signedIn?: boolean; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // Signed in, the account's language wins: chosen on another device or through the API, it applies here too.
  useEffect(() => {
    if (!pending && saved && saved !== locale && (signedIn || !hasCookie)) { setCookie(saved); router.refresh(); }
  }, [pending, signedIn, hasCookie, saved, locale, router]);
  return (
    <label className="inline-flex items-center gap-1 text-sm" data-testid="language-picker" title={label}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></svg>
      <span className="sr-only">{label}</span>
      <select aria-label={label} className="cursor-pointer rounded-md border border-current/20 bg-transparent px-1.5 py-1 text-sm" value={locale} disabled={pending}
        onChange={(e) => { const v = e.target.value; setCookie(v); start(async () => { if (signedIn) await setLanguage(v); router.refresh(); }); }}>
        {LOCALES.map((l) => <option key={l.code} value={l.code} lang={l.code} dir={l.dir}>{l.name}</option>)}
      </select>
    </label>
  );
}
