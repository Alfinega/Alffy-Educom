import Link from "next/link";
import { cookies } from "next/headers";
import { Bricolage_Grotesque } from "next/font/google";
import { getCtx } from "@/lib/auth";
import { MODE_COOKIE, parseMode } from "@/lib/theme";
import { ModeSwitch } from "./mode-switch";
import { MobileMenu, type SiteNav } from "./mobile-menu";
import { NavDropdown } from "@/components/nav-dropdown";
import "./site.css";
import { BrandLogo } from "@/components/brand-logo";

const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"], weight: ["500", "700", "800"] });

const NAV: SiteNav = [
  { label: "Features", href: "/features" },
  { label: "Product", items: [
    { href: "/#term", label: "How a term runs", hint: "From the first application to promotion day" },
    { href: "/#modules", label: "Who uses it", hint: "Staff, parents and students in one place" },
    { href: "/#fees", label: "Fees and mobile money", hint: "MTN MoMo and Airtel Money, matched to invoices" },
    { href: "/#safety", label: "Safety", hint: "Built for a place where children are online" },
  ] },
  { label: "Pricing", href: "/pricing" },
  { label: "Download", href: "/download" },
  { label: "Contact", href: "/enquiry" },
  { label: "Developers", items: [
    { href: "/developers", label: "Developer API", hint: "Connect your own systems with a key" },
    { href: "/docs/api", label: "API reference", hint: "Every service, method and field" },
    { href: "/api/rpc/educom.proto", label: "educom.proto", hint: "The contract file for generating clients" },
  ] },
];

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const signedIn = !!(await getCtx().catch(() => null));
  const mode = parseMode((await cookies()).get(MODE_COOKIE)?.value);
  return (
    <div className={`site ${display.variable} min-h-screen`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-[var(--s-paper)] focus:px-3 focus:py-2">Skip to content</a>
      <header className="s-header border-b border-[var(--s-line)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3.5 lg:py-4">
          <Link href="/" className="flex items-center gap-2.5" aria-label="EDUCOM home">
            <BrandLogo size={36} className="rounded-lg" />
            <span className="display text-lg font-extrabold sm:text-xl">EDUCOM</span>
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 text-[0.95rem] font-medium lg:flex">
            {NAV.map((n) => "items" in n
              ? <NavDropdown key={n.label} label={n.label} items={n.items} classes={{
                  button: "flex items-center gap-1.5 rounded-full px-3 py-2 hover:text-[var(--s-link)] aria-expanded:bg-[var(--s-wash)]",
                  panel: "absolute top-full z-50 mt-2 w-80 rounded-2xl border border-[var(--s-line)] bg-[var(--s-card)] p-2 shadow-[0_18px_40px_-18px_rgba(19,32,26,.45)]",
                  item: "block rounded-xl px-3.5 py-2.5 font-semibold hover:bg-[var(--s-wash)] focus-visible:bg-[var(--s-wash)]",
                  itemActive: "text-[var(--s-link)]",
                  hint: "mt-0.5 text-sm font-normal text-[var(--s-ink-2)]",
                }} />
              : <Link key={n.href} href={n.href} className="rounded-full px-3 py-2 hover:text-[var(--s-link)]">{n.label}</Link>)}
          </nav>
          <div className="flex items-center gap-2">
            <div className="hidden lg:block"><ModeSwitch mode={mode} /></div>
            {signedIn
              ? <Link href="/start" className="s-btn whitespace-nowrap max-[380px]:px-3.5 max-[380px]:text-sm">Open EDUCOM</Link>
              : <><Link href="/login" className="hidden px-3 py-2 font-medium hover:text-[var(--s-link)] lg:inline">Sign in</Link><Link href="/contact" className="s-btn whitespace-nowrap max-[380px]:px-3.5 max-[380px]:text-sm">Book a demo</Link></>}
            <MobileMenu mode={mode} nav={signedIn ? NAV : [...NAV, { href: "/login", label: "Sign in" }]} />
          </div>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="mt-24 bg-[var(--s-green-deep)] text-[#dbe8e0]">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <p className="display flex items-center gap-3 text-2xl font-extrabold text-white"><BrandLogo size={40} className="rounded-lg" />EDUCOM</p>
            <p className="mt-2 max-w-sm text-sm leading-6">School management for Ugandan schools, from admission to report card, with fees paid by mobile money. An Alffy Innovation &amp; Initiative by Alfinega.</p>
          </div>
          <div className="text-sm leading-7">
            <p className="font-semibold text-white">Product</p>
            <Link href="/features" className="block hover:text-white">Features</Link>
            <Link href="/pricing" className="block hover:text-white">Pricing</Link>
            <Link href="/download" className="block hover:text-white">Download the apps</Link>
            <Link href="/contact" className="block hover:text-white">Book a demo</Link>
            <Link href="/enquiry" className="block hover:text-white">Contact us</Link>
            <Link href="/login" className="block hover:text-white">Sign in</Link>
          </div>
          <div className="text-sm leading-7">
            <p className="font-semibold text-white">Developers</p>
            <Link href="/developers" className="block hover:text-white">Developer API</Link>
            <Link href="/docs/api" className="block hover:text-white">API reference</Link>
            <a href="/api/rpc/educom.proto" className="block hover:text-white">educom.proto</a>
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-6 gap-y-1 px-5 pb-8 text-xs text-[#9fb8aa]">
          <p>© {new Date().getFullYear()} Alfinega.</p>
          <p>Designed and built by Alffy (Alfinega)</p>
        </div>
      </footer>
    </div>
  );
}
