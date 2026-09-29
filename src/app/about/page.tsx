import Link from "next/link";
import { PageHero } from "@/components/page-hero";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavbar } from "@/components/site-navbar";

export const metadata = {
  title: "About — Alffy Educom",
  description:
    "The vision behind Alffy Educom: a unified, secure platform for global education by Alffy Alfinega.",
};

const milestones = [
  {
    phase: "Now — Website",
    body: "This site: the public face of Alffy Educom, with sign-in reserved for the platform launch.",
  },
  {
    phase: "Next — Auth & roles",
    body: "Secure sign-in with multi-factor authentication and role-based access for admins, staff, students and parents.",
  },
  {
    phase: "Then — Enrolment",
    body: "Guided student enrolment with guardian consents, fee plans and document handling.",
  },
  {
    phase: "After — Catalog & beyond",
    body: "Course catalogs, academic management, communication, marketplace and the full platform vision.",
  },
];

export default function About() {
  return (
    <div className="flex min-h-full flex-col bg-white font-sans dark:bg-black">
      <SiteNavbar />
      <main className="flex-1">
        <PageHero
          eyebrow="About"
          title="An operating system for global education"
          lede="Alffy Educom exists to bridge geographical, linguistic, institutional and curricular boundaries — while preserving institutional autonomy, data sovereignty and the highest standards of child safety."
        />
        <div className="mx-auto max-w-6xl px-6 pb-20">
          <div className="grid gap-6 md:grid-cols-3">
            <article className="rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                Unified
              </h2>
              <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                Academic management, social networking, financial commerce,
                content creation, live streaming, cloud storage and a global
                marketplace — one coherent system instead of a dozen
                subscriptions.
              </p>
            </article>
            <article className="rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                Sovereign
              </h2>
              <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                Citizens&apos; data stays in their nation&apos;s region by
                default, with per-jurisdiction compliance profiles and full
                audit trails on every sensitive operation.
              </p>
            </article>
            <article className="rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                Safe
              </h2>
              <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                Non-bypassable moderation, verifiable parental consent for
                under-13s, server-side age gating and instant safeguarding
                escalation — from the first line of code.
              </p>
            </article>
          </div>

          <h2 className="mt-20 text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Where we&apos;re headed
          </h2>
          <ol className="mt-8 space-y-4">
            {milestones.map((m, i) => (
              <li
                key={m.phase}
                className="flex gap-4 rounded-2xl bg-zinc-50 p-5 dark:bg-zinc-950"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-semibold text-zinc-900 dark:text-zinc-50">
                    {m.phase}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                    {m.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-16 rounded-2xl bg-zinc-900 px-8 py-10 text-center dark:bg-zinc-950 dark:ring-1 dark:ring-zinc-800">
            <p className="text-sm font-semibold tracking-wide text-indigo-300 uppercase">
              Owned, run, maintained and powered by Alffy Alfinega
            </p>
            <h2 className="mx-auto mt-2 max-w-xl text-2xl font-bold text-white">
              Bring your institution onto Alffy Educom
            </h2>
            <Link
              href="/signin"
              className="mt-6 inline-block rounded-full bg-white px-7 py-3 text-base font-medium text-zinc-900 transition-colors hover:bg-zinc-200"
            >
              Get started
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
