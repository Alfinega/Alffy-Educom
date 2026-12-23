import Link from "next/link";
import { cookies } from "next/headers";
import { Bricolage_Grotesque } from "next/font/google";
import { getCtx } from "@/lib/auth";
import { MODE_COOKIE, parseMode } from "@/lib/theme";
import { ModeSwitch } from "./mode-switch";
import { MobileMenu, type SiteNav } from "./mobile-menu";
import { FitHeader } from "./fit-header";
import { NavDropdown } from "@/components/nav-dropdown";
import "./site.css";
import { BrandLogo } from "@/components/brand-logo";
import { LanguagePicker } from "@/components/language-picker";
import { getT, userLanguage } from "@/lib/i18n";
import { LANG_COOKIE } from "@/lib/i18n-dict";

const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"], weight: ["500", "700", "800"] });

const navIn = (t: (s: string) => string): SiteNav => [
  { label: t("Features"), href: "/features" },
  { label: t("Product"), items: [
    { href: "/#term", label: t("How a term runs"), hint: t("From the first application to promotion day") },
    { href: "/#modules", label: t("Who uses it"), hint: t("Staff, parents and students in one place") },
    { href: "/#fees", label: t("Fees and mobile money"), hint: t("MTN MoMo and Airtel Money, matched to invoices") },
    { href: "/#safety", label: t("Safety"), hint: t("Built for a place where children are online") },
  ] },
  { label: t("Pricing"), href: "/pricing" },
  { label: t("Download"), href: "/download" },
  { label: t("Contact"), href: "/enquiry" },
  { label: t("Developers"), items: [
    { href: "/developers", label: t("Developer API"), hint: t("Connect your own systems with a key") },
    { href: "/docs/api", label: t("API reference"), hint: t("Every service, method and field") },
    { href: "/api/rpc/educom.proto", label: "educom.proto", hint: t("The contract file for generating clients") },
  ] },
];

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx().catch(() => null), signedIn = !!ctx;
  const jar = await cookies();
  const mode = parseMode(jar.get(MODE_COOKIE)?.value);
  const { t, locale } = await getT();
  const NAV = navIn(t);
  const modeNames = { light: t("Light"), dark: t("Dark"), system: t("Device"), theme: t("Theme") };
  const saved = ctx ? await userLanguage(ctx.user.id) : null;
  const lang = <LanguagePicker locale={locale} saved={saved} hasCookie={!!jar.get(LANG_COOKIE)?.value} signedIn={signedIn} label={t("Language")} />;
  return (
    <div className={`site ${display.variable} min-h-screen`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-[var(--s-paper)] focus:px-3 focus:py-2">{t("Skip to content")}</a>
      <header className="s-header border-b border-[var(--s-line)]">
        <FitHeader
          logo={<Link href="/" className="flex items-center gap-2.5 whitespace-nowrap" aria-label={t("EDUCOM home")}>
            <BrandLogo size={36} className="rounded-lg" />
            <span className="display text-lg font-extrabold sm:text-xl">EDUCOM</span>
          </Link>}
          labels={NAV.map((n) => ({ text: n.label, drop: "items" in n }))}
          nav={NAV.map((n) => "items" in n
            ? <NavDropdown key={n.label} label={n.label} items={n.items} classes={{
                button: "flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 hover:text-[var(--s-link)] aria-expanded:bg-[var(--s-wash)]",
                panel: "absolute top-full z-50 mt-2 w-80 whitespace-normal rounded-2xl border border-[var(--s-line)] bg-[var(--s-card)] p-2 shadow-[0_18px_40px_-18px_rgba(19,32,26,.45)]",
                item: "block rounded-xl px-3.5 py-2.5 font-semibold hover:bg-[var(--s-wash)] focus-visible:bg-[var(--s-wash)]",
                itemActive: "text-[var(--s-link)]",
                hint: "mt-0.5 text-sm font-normal text-[var(--s-ink-2)]",
              }} />
            : <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-full px-3 py-2 hover:text-[var(--s-link)]">{n.label}</Link>)}
          lang={lang}
          theme={<ModeSwitch mode={mode} names={modeNames} />}
          extras={<>{!signedIn && <Link href="/login" className="whitespace-nowrap px-3 py-2 font-medium hover:text-[var(--s-link)]">{t("Sign in")}</Link>}</>}
          cta={signedIn
            ? <Link href="/start" className="s-btn whitespace-nowrap max-[380px]:px-3.5 max-[380px]:text-sm">{t("Open EDUCOM")}</Link>
            : <Link href="/contact" className="s-btn whitespace-nowrap max-[380px]:px-3.5 max-[380px]:text-sm">{t("Book a demo")}</Link>}
          menu={<MobileMenu mode={mode} modeNames={modeNames} nav={signedIn ? NAV : [...NAV, { href: "/login", label: t("Sign in") }]} labels={{ open: t("Open menu"), close: t("Close menu"), theme: t("Theme") }} />}
        />
      </header>
      <main id="main">{children}</main>
      <footer className="mt-24 bg-[var(--s-green-deep)] text-[#dbe8e0]">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <p className="display flex items-center gap-3 text-2xl font-extrabold text-white"><BrandLogo size={40} className="rounded-lg" />EDUCOM</p>
            <p className="mt-2 max-w-sm text-sm leading-6">{t("School management for Ugandan schools, from admission to report card, with fees paid by mobile money. An Alffy Innovation & Initiative by Alfinega.")}</p>
          </div>
          <div className="text-sm leading-7">
            <p className="font-semibold text-white">{t("Product")}</p>
            <Link href="/features" className="block hover:text-white">{t("Features")}</Link>
            <Link href="/pricing" className="block hover:text-white">{t("Pricing")}</Link>
            <Link href="/download" className="block hover:text-white">{t("Download the apps")}</Link>
            <Link href="/contact" className="block hover:text-white">{t("Book a demo")}</Link>
            <Link href="/enquiry" className="block hover:text-white">{t("Contact us")}</Link>
            <Link href="/login" className="block hover:text-white">{t("Sign in")}</Link>
          </div>
          <div className="text-sm leading-7">
            <p className="font-semibold text-white">{t("Developers")}</p>
            <Link href="/developers" className="block hover:text-white">{t("Developer API")}</Link>
            <Link href="/docs/api" className="block hover:text-white">{t("API reference")}</Link>
            <a href="/api/rpc/educom.proto" className="block hover:text-white">educom.proto</a>
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-6 gap-y-1 px-5 pb-8 text-xs text-[#9fb8aa]">
          <p>© {new Date().getFullYear()} Alfinega.</p>
          <p>{t("Designed and built by Alffy (Alfinega)")}</p>
          <div className="flex w-full items-center gap-3 pt-3"><span>{t("Theme")}</span><div className="rounded-full bg-[var(--s-paper)]"><ModeSwitch mode={mode} names={modeNames} /></div></div>
        </div>
      </footer>
    </div>
  );
}
