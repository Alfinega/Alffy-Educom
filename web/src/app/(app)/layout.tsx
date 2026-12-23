import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/rbac";
import { OPERATOR_FUNCTIONS, SYSTEM_ROLE_LABEL } from "@/lib/chain-rules";
import { logout, switchSchool } from "../login/actions";
import { cookies } from "next/headers";
import { SideNav } from "@/components/app-nav";
import { navFor } from "@/lib/nav";
import { Shell } from "@/components/shell";
import { ThemePicker } from "@/components/theme-picker";
import { SupportBanner } from "@/components/support-banner";
import { OfflineKit } from "@/components/offline-kit";
import { APP_EMBED_COOKIE } from "@/lib/app-session";
import { ACCENT_COOKIE, MODE_COOKIE, SIDEBAR_COOKIE, parseAccent, parseMode } from "@/lib/theme";
import { BrandLogo } from "@/components/brand-logo";
import { NotificationBell } from "@/components/notification-bell";
import { LanguagePicker } from "@/components/language-picker";
import { getT, userLanguage } from "@/lib/i18n";
import { LANG_COOKIE } from "@/lib/i18n-dict";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireCtx();
  // A temporary password or a role that requires two-step sign-in: finish that before anything else.
  if (!ctx.impersonation && (ctx.mustChangePassword || ctx.needsMfaSetup)) redirect("/account");
  const { t, locale } = await getT();
  const navGroups = navFor(ctx.perms, ctx.user.systemRole, ctx.planOff);
  // Shown in the person's language; the English names stay the keys for offline pages and tests.
  const groups = navGroups.map((g) => ({ ...g, label: t(g.label), items: g.items.map((i) => ({ ...i, label: t(i.label) })) }));
  const roleText = ctx.user.systemRole
    ? t(SYSTEM_ROLE_LABEL[ctx.user.systemRole]) + (ctx.user.systemFunction ? ` · ${t(OPERATOR_FUNCTIONS[ctx.user.systemFunction]?.label ?? ctx.user.systemFunction)}` : "")
    : ctx.memberships.map((m) => t(ROLE_LABEL[m.role]) + (m.department ? ` · ${m.department}` : "")).join(", ");
  const jar = await cookies();
  const savedLang = await userLanguage(ctx.user.id);
  const sidebar = (<>
    <Link href="/start" className="mb-6 flex items-center gap-2">
      <BrandLogo size={32} className="rounded-lg" />
      <span className="font-semibold">EDUCOM</span>
    </Link>
    <SideNav groups={groups} />
    <div className="space-y-3 border-t border-stone-200 pt-3 text-sm">
      <ThemePicker mode={parseMode(jar.get(MODE_COOKIE)?.value)} accent={parseAccent(jar.get(ACCENT_COOKIE)?.value)} labels={{ light: t("Light"), dark: t("Dark"), system: t("Device"), theme: t("Theme") }} />
      <div>
        <div className="font-medium">{ctx.user.name}</div>
        <div className="text-xs text-stone-500">{roleText}</div>
        <div className="mt-2 flex gap-3 text-xs text-stone-500"><Link href="/account" className="hover:text-ink">{t("My account")}</Link><Link href="/offline" className="hover:text-ink">{t("Offline")}</Link><form action={logout} data-offline="signout"><button className="hover:text-ink">{t("Sign out")}</button></form></div>
        <p className="mt-3 text-[11px] text-stone-500">{t("Designed and built by Alffy (Alfinega)")}</p>
      </div>
    </div>
  </>);
  const top = (<>
    <div className="min-w-0">
      <div className="truncate text-sm font-semibold">{ctx.school.name}</div>
      <div className="truncate text-xs text-stone-500">{ctx.school.country} · {ctx.school.currency}</div>
    </div>
    {ctx.allSchools.length > 1 && (
      <form action={switchSchool} className="flex items-center gap-2">
        <select name="schoolId" defaultValue={ctx.school.id} aria-label={t("School")} className="input w-auto max-w-40 py-1">
          {ctx.allSchools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button className="btn-secondary btn-sm">{t("Switch")}</button>
      </form>
    )}
    <div className="ms-auto flex shrink-0 items-center gap-2"><LanguagePicker locale={locale} saved={savedLang} hasCookie={!!jar.get(LANG_COOKIE)?.value} signedIn label={t("Language")} />{!ctx.impersonation && <NotificationBell />}</div>
  </>);
  const banner = (ctx.readOnly || ctx.warnings.length > 0 || ctx.switchedOff.length > 0) ? (
    <div className="space-y-1 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:px-6" role="status">
      {ctx.readOnly && <p><b>{t("Read-only.")}</b> {ctx.readOnly}</p>}
      {ctx.warnings.map((w) => <p key={w}>{w}</p>)}
      {ctx.switchedOff.map((k) => <p key={k.feature}><b>{k.feature}</b>{" "}{t("is switched off")}{k.region ? ` in ${k.region}` : k.platform ? " on EDUCOM" : ""}: {k.reason}</p>)}
    </div>
  ) : null;
  const support = ctx.impersonation && <SupportBanner imp={ctx.impersonation} userName={ctx.user.name} />;
  // Every page this person can open is kept on the device for offline use (not during support sign-in).
  // Inside the EDUCOM apps, screens show without the website's sidebar and top bar: the app has its own menus.
  const embedded = jar.get(APP_EMBED_COOKIE)?.value === "1";
  const offline = <OfflineKit owner={`${ctx.user.id}:${ctx.school.id}`} pages={["/offline", ...navGroups.flatMap((g) => g.items.map((i) => i.href))]} enabled={!ctx.impersonation} embedded={embedded} />;
  if (embedded) return <div className="min-h-screen">{offline}{support}{banner}<main className="mx-auto w-full max-w-6xl p-3 sm:p-6">{children}</main></div>;
  const draftNote = locale !== "en" ? <p className="border-b border-stone-200 px-3 py-1 text-xs text-stone-500 sm:px-6" data-testid="translation-note">{t("Some words are still in English while EDUCOM finishes the translation.")}</p> : null;
  return <Shell sidebar={sidebar} top={top} banner={<>{offline}{support}{banner}{draftNote}</>} collapsed={jar.get(SIDEBAR_COOKIE)?.value === "hidden"}>{children}</Shell>;
}
