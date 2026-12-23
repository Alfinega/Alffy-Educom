"use client";
import { createContext, useCallback, useContext } from "react";

/* Translations for client components (C-EDU-096). The root layout sends only the lines that client components use
   (i18n-client-keys.ts, kept up to date by a test), already in the person's language; English sends none. */
const Ctx = createContext<Record<string, string>>({});

export function I18nProvider({ dict, children }: { dict: Record<string, string>; children: React.ReactNode }) {
  return <Ctx.Provider value={dict}>{children}</Ctx.Provider>;
}

/** The translator for a client component: t("English line") gives the line in the person's language. */
export function useT() {
  const dict = useContext(Ctx);
  return useCallback((en: string) => dict[en] || en, [dict]);
}
