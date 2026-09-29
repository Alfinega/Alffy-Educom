import Link from "next/link";
import { PageHero } from "@/components/page-hero";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavbar } from "@/components/site-navbar";

export const metadata = {
  title: "Institutions — Alffy Educom",
  description:
    "Alffy Educom serves every institution type, with roles and portals for admins, staff, students and parents.",
};

const types = [
  {
    title: "Primary & elementary schools",
    body: "Simple enrolment, guardian-first communication, attendance and foundational grading — with verifiable parental consent and age-gated access built in for young learners.",
  },
  {
    title: "Secondary & high schools",
    body: "Timetabling with conflict detection, continuous assessment and exam management, house systems, sections and streams, and promotion policies per subject.",
  },
  {
    title: "Colleges, polytechnics & vocational",
    body: "Multi-stage academic structures, competency-style assessment support, resource libraries and scheduling for workshops and practicals.",
  },
  {
    title: "Universities & higher education",
    body: "Departments with empowered heads, faculties and campuses, research-grade reporting, transcripts and dossiers, and institution-wide analytics.",
  },
  {
    title: "International & multi-campus groups",
    body: "One system across campuses and countries: per-campus scoping, multi-curriculum support, multi-currency finance and per-nation data residency.",
  },
  {
    title: "Online & remote providers",
    body: "Virtual classrooms, VOD libraries, global enrolment and payments, and proctored e-exams with auto-save failsafes for unreliable connections.",
  },
  {
    title: "Education ministries & departments",
    body: "Oversight across institutions with platform-level reporting, compliance profiles per jurisdiction and audit-complete records.",
  },
  {
    title: "Tutors, creators & publishers",
    body: "Sell courses, resources and live sessions on the global marketplace with seller tiers, escrow-protected payouts and tax handling.",
  },
];

const roles = [
  {
    title: "Institution admins",
    body: "Full control of staff, curriculum, finance, branding and sixteen categories of school settings.",
  },
  {
    title: "Heads of department",
    body: "Department-scoped oversight of teachers, subjects, exams and resources.",
  },
  {
    title: "Staff & teachers",
    body: "Delivery, grading, attendance and communication for their own classes — plus a safeguarding override that escalates instantly.",
  },
  {
    title: "Students",
    body: "Learning, submissions, collaboration and marketplace access — gated by age classification.",
  },
  {
    title: "Parents & guardians",
    body: "Progress tracking, fee management, communication and consent — scoped relationally to their own children.",
  },
];

export default function Institutions() {
  return (
    <div className="flex min-h-full flex-col bg-white font-sans dark:bg-black">
      <SiteNavbar />
      <main className="flex-1">
        <PageHero
          eyebrow="Institutions"
          title="Every school, every level, every nation"
          lede="From a single village primary school to a multi-campus international group to a government ministry — one platform, scoped precisely to each institution's shape."
        />
        <div className="mx-auto max-w-6xl px-6 pb-20">
          <div className="grid gap-6 sm:grid-cols-2">
            {types.map((t) => (
              <article
                key={t.title}
                className="rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800"
              >
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  {t.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                  {t.body}
                </p>
              </article>
            ))}
          </div>
          <h2 className="mt-20 text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            A portal for every role
          </h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {roles.map((r) => (
              <article
                key={r.title}
                className="rounded-2xl bg-zinc-50 p-6 dark:bg-zinc-950"
              >
                <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  {r.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                  {r.body}
                </p>
              </article>
            ))}
            <article className="flex flex-col justify-center rounded-2xl bg-indigo-600 p-6">
              <h3 className="text-lg font-semibold text-white">
                Find your tier
              </h3>
              <p className="mt-2 text-sm leading-6 text-indigo-100">
                Five subscription tiers scale from a 50-student pilot to a
                national deployment.
              </p>
              <Link
                href="/pricing"
                className="mt-4 inline-block self-start rounded-full bg-white px-5 py-2 text-sm font-medium text-indigo-700 transition-colors hover:bg-indigo-50"
              >
                View pricing
              </Link>
            </article>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
