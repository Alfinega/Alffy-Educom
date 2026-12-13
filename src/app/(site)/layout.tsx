import Link from "next/link";
import { cookies } from "next/headers";
import { Bricolage_Grotesque } from "next/font/google";
import { getCtx } from "@/lib/auth";
import { MODE_COOKIE, parseMode } from "@/lib/theme";
import { ModeSwitch } from "./mode-switch";
import { MobileMenu } from "./mobile-menu";
import "./site.css";

const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"], weight: ["500", "700", "800"] });

const NAV = [
  { href: "/#modules", label: "What's inside" },
  { href: "/pricing", label: "Pricing" },
  { href: "/developers", label: "Developers" },
  { href: "/docs/api", label: "API docs" },
];

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const signedIn = !!(await getCtx().catch(() => null));
  const mode = parseMode((await cookies()).get(MODE_COOKIE)?.value);
  return (
    <div className={`site ${display.variable} min-h-screen`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-[var(--s-paper)] focus:px-3 focus:py-2">Skip to content</a>
      <header className="relative border-b border-[var(--s-line)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3.5 lg:py-4">
          <Link href="/" className="flex items-center gap-2.5" aria-label="EDUCOM home">
            <span className="display grid h-9 w-9 place-items-center rounded-lg bg-[var(--s-green)] text-lg font-extrabold text-white">E</span>
            <span className="display text-lg font-extrabold sm:text-xl">EDUCOM</span>
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-6 text-[0.95rem] font-medium lg:flex">
            {NAV.map((n) => <Link key={n.href} href={n.href} className="hover:text-[var(--s-link)]">{n.label}</Link>)}
          </nav>
          <div className="flex items-center gap-2">
            <div className="hidden lg:block"><ModeSwitch mode={mode} /></div>
            {signedIn
              ? <Link href="/start" className="s-btn whitespace-nowrap max-[380px]:px-3.5 max-[380px]:text-sm">Open EDUCOM</Link>
              : <><Link href="/login" className="hidden px-3 py-2 font-medium hover:text-[var(--s-link)] lg:inline">Sign in</Link><Link href="/contact" className="s-btn whitespace-nowrap max-[380px]:px-3.5 max-[380px]:text-sm">Book a demo</Link></>}
            <MobileMenu mode={mode} links={signedIn ? NAV : [...NAV, { href: "/login", label: "Sign in" }]} />
          </div>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="mt-24 bg-[var(--s-green-deep)] text-[#dbe8e0]">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <p className="display text-2xl font-extrabold text-white">EDUCOM</p>
            <p className="mt-2 max-w-sm text-sm leading-6">School management for Ugandan schools, from admission to report card, with fees paid by mobile money. An Alffy Innovation &amp; Initiative by Alfinega.</p>
          </div>
          <div className="text-sm leading-7">
            <p className="font-semibold text-white">Product</p>
            <Link href="/#modules" className="block hover:text-white">What&apos;s inside</Link>
            <Link href="/pricing" className="block hover:text-white">Pricing</Link>
            <Link href="/contact" className="block hover:text-white">Book a demo</Link>
            <Link href="/login" className="block hover:text-white">Sign in</Link>
          </div>
          <div className="text-sm leading-7">
            <p className="font-semibold text-white">Developers</p>
            <Link href="/developers" className="block hover:text-white">Developer API</Link>
            <Link href="/docs/api" className="block hover:text-white">API reference</Link>
            <a href="/api/rpc/educom.proto" className="block hover:text-white">educom.proto</a>
          </div>
        </div>
        <p className="mx-auto max-w-6xl px-5 pb-8 text-xs text-[#9fb8aa]">© {new Date().getFullYear()} Alfinega.</p>
      </footer>
    </div>
  );
}
