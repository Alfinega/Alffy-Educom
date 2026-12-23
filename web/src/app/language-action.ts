"use server";
import { cookies } from "next/headers";
import { getCtx } from "@/lib/auth";
import { LANG_COOKIE, isLocale } from "@/lib/i18n-dict";
import { saveUserLanguage } from "@/lib/i18n";

/** Sets the language for this device, and on the account when signed in (C-EDU-087, C-EDU-093). */
export async function setLanguage(language: string): Promise<{ ok?: string; error?: string }> {
  if (!isLocale(language)) return { error: "Pick one of the languages EDUCOM offers." };
  (await cookies()).set(LANG_COOKIE, language, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const ctx = await getCtx().catch(() => null);
  if (ctx) await saveUserLanguage(ctx, language);
  return { ok: "Saved." };
}
