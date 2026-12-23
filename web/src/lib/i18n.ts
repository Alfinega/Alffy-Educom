import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { UserError } from "./errors";
import { dateLocale } from "./i18n-format";
import { LANG_COOKIE, cleanOverrides, dirOf, isLocale, translator, type Locale, type Overrides } from "./i18n-dict";

/* Languages (C-EDU-087): which language a page is shown in, and EDUCOM staff's corrections. */

export const overrides = cache(async (): Promise<Overrides> => {
  const [row] = await db.select({ value: s.platformSettings.value }).from(s.platformSettings).where(eq(s.platformSettings.key, "i18n"));
  const c = cleanOverrides(row?.value ?? {});
  return c.ok ? c.value : {};
});

/** The language for this request: the person's choice (kept in a cookie), else English. The browser's language is
    only offered as a suggestion, since most pages are still in English and a right-to-left frame around English text reads badly. */
export const currentLocale = cache(async (): Promise<Locale> => {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLocale(v) ? v : "en";
});

export async function getT() {
  const locale = await currentLocale();
  return { locale, dir: dirOf(locale), t: translator(locale, await overrides()) };
}

/** A translator for someone else's language, such as the recipient of an email or SMS (C-EDU-103). */
export async function tFor(locale: string | null | undefined) {
  const l: Locale = isLocale(locale) ? locale : "en";
  return { locale: l, dir: dirOf(l), t: translator(l, await overrides()) };
}

/** A translator for one person: the language saved on their account, else the language of this request when there is one. */
export async function tForUser(userId: string | null | undefined) {
  let lang: string | null = userId ? await userLanguage(userId) : null;
  if (!lang) { try { lang = await currentLocale(); } catch { lang = null; } }
  return tFor(lang);
}

/** Saves a person's language on their account so it follows them to other devices and the API. */
export async function saveUserLanguage(ctx: { user: { id: string }; school: { id: string } | null }, language: string) {
  if (!isLocale(language)) throw new UserError("Pick one of the languages EDUCOM offers.");
  await db.update(s.users).set({ language }).where(eq(s.users.id, ctx.user.id));
  await audit(ctx, "account.language", "user", ctx.user.id, { language });
  return language;
}
export async function userLanguage(userId: string): Promise<Locale | null> {
  const u = await db.query.users.findFirst({ where: eq(s.users.id, userId), columns: { language: true } });
  return isLocale(u?.language) ? u!.language as Locale : null;
}

export async function saveOverrides(ctx: { user: { id: string; systemRole: string | null } }, value: unknown) {
  if (ctx.user.systemRole !== "system_master" && ctx.user.systemRole !== "system_admin") throw new UserError("Only EDUCOM staff change translations.");
  const c = cleanOverrides(value);
  if (!c.ok) throw new UserError(c.error);
  const before = await overrides();
  const merged: Overrides = { ...before, ...c.value };
  await db.insert(s.platformSettings).values({ key: "i18n", value: merged, updatedBy: ctx.user.id })
    .onConflictDoUpdate({ target: s.platformSettings.key, set: { value: merged, updatedBy: ctx.user.id, updatedAt: new Date() } });
  await audit({ user: ctx.user, school: null }, "platform.i18n.update", "platform_settings", "i18n", { languages: Object.keys(c.value) });
  return merged;
}

/** The date and number locale for the reader's language (for toLocaleString). */
export async function getLoc() { return dateLocale((await getT()).locale); }
