import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ActionForm, Submit } from "@/components/action-form";
import { getCtx } from "@/lib/auth";
import { login } from "@/app/login/actions";
import { PasskeySignIn } from "@/components/passkey-sign-in";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Sign in") };
}

/*
 * The sign-in page lives in the (site) group so it keeps the public website's header and footer:
 * someone who pressed "Sign in" can still go back to any page first. The two-step code page and the
 * sign-in actions stay in app/login.
 */

/* What a school gets, in the words the public site already uses (see (site)/page.tsx and features). */
const HIGHLIGHTS = [
  { title: "Registers in two taps", text: "Parents of absent students get an SMS the same morning." },
  { title: "Marks to report cards", text: "Approved marks become report cards parents open on their phones." },
  { title: "Fees by mobile money", text: "MTN MoMo and Airtel Money, matched to the right invoice with a receipt." },
  { title: "Lessons and exams online", text: "Live lessons and timed exams that keep working when the network drops." },
];

const ROLES = ["Head teachers", "Bursars", "Teachers", "Parents", "Students"];

function Tick() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" className="mt-0.5 shrink-0" fill="none">
      <circle cx="10" cy="10" r="10" fill="currentColor" opacity=".18" />
      <path d="M6 10.4l2.6 2.6L14.2 7.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Left half: what EDUCOM is. On phones it drops below the form, so signing in stays the first thing. */
async function Showcase() {
  const { t } = await getT();
  return (
    <section
      aria-labelledby="showcase-title"
      className="relative isolate flex h-full flex-col overflow-hidden bg-[var(--s-green-deep)] px-6 py-10 text-white sm:px-10 lg:rounded-[1.75rem] lg:px-12 lg:py-12"
    >
      {/* Soft light and a faint exercise-book grid; decoration only. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60rem_40rem_at_-10%_-10%,rgba(255,255,255,.14),transparent_60%),radial-gradient(40rem_30rem_at_110%_110%,rgba(242,183,5,.18),transparent_60%)]" />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-[.06] [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:28px_28px]" />

      <div className="my-auto max-w-xl">
        <p className="text-sm font-semibold uppercase tracking-[.18em] text-[#f2d16b]">{t("School management for Ugandan schools")}</p>
        <h2 id="showcase-title" className="display mt-3 text-3xl font-extrabold leading-[1.08] sm:text-4xl xl:text-[3rem]">
          {t("Run the whole school term from one login.")}
        </h2>
        <p className="mt-4 max-w-lg text-base leading-7 text-white/80 sm:text-lg sm:leading-8">
          {t("Admissions, registers, marks, report cards and school fees for secondary schools, in one place for staff, parents and students.")}
        </p>

        <ul className="mt-8 grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {HIGHLIGHTS.map((h) => (
            <li key={h.title} className="flex gap-3 text-[#bfe6cf]">
              <Tick />
              <div>
                <p className="font-semibold text-white">{t(h.title)}</p>
                <p className="mt-0.5 text-sm leading-6 text-white/70">{t(h.text)}</p>
              </div>
            </li>
          ))}
        </ul>

        {/* The two things a parent actually receives, as on the home page. Illustrative, not live data. */}
        <div aria-hidden className="mt-10 hidden gap-4 sm:flex">
          <div className="w-56 -rotate-2 rounded-xl bg-white p-4 text-[#14201a] shadow-2xl shadow-black/30">
            <p className="text-xs text-[#5d6a63]">{t("Fee payment received")}</p>
            <p className="display mt-1 text-2xl font-extrabold tabular-nums">UGX 450,000</p>
            <p className="mt-1 text-xs text-[#5d6a63]">{t("Paid with MTN MoMo. Balance: UGX 0")}</p>
          </div>
          <div className="mt-6 max-w-[15rem] rotate-1 rounded-2xl rounded-bl-sm border border-white/15 bg-white/10 px-4 py-3 text-sm leading-6 shadow-xl backdrop-blur">
            <p className="text-xs text-white/60">{t("SMS to a parent")}</p>
            {t("Aisha was marked absent today. Please contact the school if this is unexpected.")}
          </div>
        </div>
      </div>

      <div className="mt-10 border-t border-white/15 pt-6">
        <p className="text-xs font-semibold uppercase tracking-[.16em] text-white/60">{t("Everyone signs in here")}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {ROLES.map((r) => <li key={r} className="rounded-full border border-white/20 bg-white/5 px-3 py-1 text-sm">{t(r)}</li>)}
        </ul>
        <p className="mt-5 text-sm text-white/70">
          {t("Works in any browser and on Android, iPhone, Windows, Mac and Linux.")}{" "}
          <Link href="/features" className="font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">{t("See all features")}</Link>
        </p>
      </div>
    </section>
  );
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ ended?: string }> }) {
  if (await getCtx()) redirect("/start");
  const ended = (await searchParams).ended === "1";
  const { t } = await getT();
  return (
    <div className="mx-auto grid max-w-6xl gap-0 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] lg:gap-12 lg:px-5 lg:pt-10">
      {/* Sign-in comes first in the page order, so phones and screen readers reach it first. */}
      <section aria-labelledby="signin-title" className="order-1 flex flex-col justify-center px-5 py-12 sm:px-10 lg:order-2 lg:px-0 lg:py-10">
        <div className="mx-auto w-full max-w-sm">
          <h1 id="signin-title" className="display text-[2rem] font-extrabold leading-tight">{t("Welcome back")}</h1>
          <p className="s-muted mt-1.5">{t("Sign in to EDUCOM. One account for every school you belong to.")}</p>
          {ended && (
            <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status" data-educom-error="session-ended">
              <b>{t("Your session ended.")}</b>{" "}{t("For your safety you've been signed out. Sign in again to carry on; anything saved on this device is still there.")}
            </div>
          )}
          <ActionForm action={login} className="card mt-7 space-y-4 p-6 shadow-[0_18px_40px_-24px_rgba(19,32,26,.35)]">
            <div>
              <label className="label" htmlFor="email">{t("Email or username")}</label>
              <input className="input py-2.5" id="email" name="email" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" required />
              <p className="s-muted mt-1 text-xs">{t("Students without an email: use the username from your school, like")} <span className="font-mono">mss.adm_2026_0012</span>.</p>
            </div>
            <div>
              <label className="label" htmlFor="password">{t("Password")}</label>
              <input className="input py-2.5" id="password" name="password" type="password" autoComplete="current-password" required />
            </div>
            <Submit className="btn w-full py-2.5">{t("Sign in")}</Submit>
          </ActionForm>
          <p className="s-muted mt-3 text-center text-xs">{t("If your account uses two-step sign-in, we'll ask for your code next.")}</p>
          <div className="mt-4"><PasskeySignIn /></div>
          <p className="mt-2 text-center text-sm"><Link className="underline hover:text-[var(--s-link)]" href="/login/email">{t("Sign in with a code sent to your email")}</Link></p>
          <p className="mt-1 text-center text-sm"><Link className="underline hover:text-[var(--s-link)]" href="/login/qr">{t("Sign in with a QR code from your phone")}</Link></p>
          <div className="mt-8 rounded-2xl border border-[var(--s-line)] bg-[var(--s-wash)] p-5 text-sm">
            <p className="font-semibold">{t("New to EDUCOM?")}</p>
            <p className="s-muted mt-0.5">{t("See it set up with your own school's classes and fees.")}</p>
            <Link href="/contact" className="s-btn mt-4 w-full">{t("Book a demo for your school")}</Link>
          </div>
          {process.env.NODE_ENV !== "production" && (
            <p className="s-muted mt-4 text-center text-xs">Demo: admin@demo.educom.test · password Educom-demo-2026</p>
          )}
        </div>
      </section>
      <div className="order-2 lg:order-1"><Showcase /></div>
    </div>
  );
}
