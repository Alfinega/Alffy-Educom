import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavbar } from "@/components/site-navbar";

const stats = [
  { value: "195+", label: "Nations served at full scale" },
  { value: "100+", label: "Languages on the roadmap" },
  { value: "35+", label: "Platform modules planned" },
  { value: "8", label: "Roles from System Master to Parent" },
];

const features = [
  {
    title: "Academic management",
    body: "Classes, timetables, attendance, grading, e-exams and report cards — across every curriculum from nursery to university.",
  },
  {
    title: "Admissions & enrolment",
    body: "Application pipelines, a guided enrolment wizard, guardian consents and bulk import — built for registrars.",
  },
  {
    title: "Communication",
    body: "Realtime chat, email, SMS broadcasts, announcements and video conferencing for the whole school community.",
  },
  {
    title: "Fees & marketplace",
    body: "Invoicing, receipts, scholarships and a global marketplace for courses and resources — multi-currency ready.",
  },
  {
    title: "Safety first",
    body: "Layered content moderation, age-gated access and safeguarding escalation — child safety is non-negotiable.",
  },
  {
    title: "Global by design",
    body: "Multi-curriculum ontology, RTL and complex-script support, per-nation data residency and compliance.",
  },
];

const institutions = [
  "Primary & elementary schools",
  "Secondary & high schools",
  "Colleges & polytechnics",
  "Universities",
  "International school groups",
  "Online & remote providers",
  "Education ministries",
  "Tutors, creators & publishers",
];

export default function Home() {
  return (
    <div className="flex min-h-full flex-col bg-white font-sans dark:bg-black">
      <SiteNavbar />
      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 py-24 text-center sm:py-32">
          <p className="mb-4 inline-block rounded-full border border-indigo-200 bg-indigo-50 px-4 py-1 text-xs font-semibold tracking-wide text-indigo-700 uppercase dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-300">
            An Alffy Alfinega initiative
          </p>
          <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight text-zinc-900 sm:text-6xl dark:text-zinc-50">
            One platform for global education
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            Alffy Educom is the international education management system for
            every school, campus and curriculum on Earth — academic management,
            communication, finance and marketplace in a single secure platform.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Link
              href="/signin"
              className="rounded-full bg-indigo-600 px-7 py-3 text-base font-medium text-white transition-colors hover:bg-indigo-500"
            >
              Get started
            </Link>
            <a
              href="/platform"
              className="rounded-full border border-zinc-300 px-7 py-3 text-base font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-50 dark:hover:bg-zinc-900"
            >
              Explore the platform
            </a>
          </div>
          <dl className="mx-auto mt-16 grid max-w-4xl grid-cols-2 gap-8 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label}>
                <dt className="order-2 mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  {s.label}
                </dt>
                <dd className="order-1 text-3xl font-bold text-zinc-900 dark:text-zinc-50">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Features */}
        <section className="border-t border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <h2 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Everything a school runs on
            </h2>
            <p className="mt-3 max-w-2xl text-zinc-600 dark:text-zinc-400">
              Six pillars covering the full life of an institution — from the
              registrar&apos;s office to the classroom to the marketplace.
            </p>
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((f) => (
                <article
                  key={f.title}
                  className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-black"
                >
                  <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                    {f.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                    {f.body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Institutions */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Built for every kind of institution
          </h2>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {institutions.map((name) => (
              <li
                key={name}
                className="rounded-xl border border-zinc-200 px-4 py-3 text-sm font-medium text-zinc-700 dark:border-zinc-800 dark:text-zinc-300"
              >
                {name}
              </li>
            ))}
          </ul>
        </section>

        {/* Safety */}
        <section className="border-t border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <h2 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Safety and trust are structural
            </h2>
            <p className="mt-3 max-w-2xl text-zinc-600 dark:text-zinc-400">
              Role-based access with contextual enforcement, audited emergency
              controls, and compliance with GDPR, FERPA, COPPA and equivalent
              regulations worldwide.
            </p>
          </div>
        </section>

        {/* Global CTA */}
        <section className="mx-auto max-w-6xl px-6 py-20 text-center">
          <h2 className="mx-auto max-w-2xl text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Borderless, multilingual, curriculum-agnostic
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-zinc-600 dark:text-zinc-400">
            Support for the world&apos;s curricula and 100+ languages — with
            full RTL support and per-nation data residency.
          </p>
          <Link
            href="/signin"
            className="mt-8 inline-block rounded-full bg-indigo-600 px-7 py-3 text-base font-medium text-white transition-colors hover:bg-indigo-500"
          >
            Join Alffy Educom
          </Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
