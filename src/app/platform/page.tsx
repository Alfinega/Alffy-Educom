import Link from "next/link";
import { PageHero } from "@/components/page-hero";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavbar } from "@/components/site-navbar";

export const metadata = {
  title: "Platform — Alffy Educom",
  description:
    "Every module of the Alffy Educom platform: academics, communication, finance, content, safety and 3D.",
};

const categories = [
  {
    title: "Academic management",
    body: "The operating core of a school: realtime virtual classrooms, a secure exam platform with question banks and auto-grading, automated timetabling with conflict detection, per-class attendance with analytics, a full grading hub (weighted averages, GPA, ranking, report cards) and automated report generation with PDF export.",
  },
  {
    title: "Admissions & enrolment",
    body: "A complete admissions pipeline — application, review, interview, decision, enrolment — plus a guided six-step enrolment wizard covering student info, admission, guardians with fee-payer designation, health and academics, logistics and finance, and documents with parental and privacy consents.",
  },
  {
    title: "Communication & collaboration",
    body: "Realtime chat with role-scoped messaging, SMS and email broadcasting to whole schools, classes or roles, a full email client, multi-channel notifications, events with RSVP, live streaming and video conferencing with breakout rooms.",
  },
  {
    title: "Social & content",
    body: "Community feeds, short-form education reels, educator and alumni networking, and Pages — a website builder with custom domains for institutions and creators.",
  },
  {
    title: "Fees, billing & marketplace",
    body: "Finance dashboards, invoicing, online and mobile-money payments, scholarships, refunds and expenses — plus a global marketplace for courses, resources, assessments, media and live sessions, with wallets, escrow and payouts. See also: pricing.",
  },
  {
    title: "Storage & resources",
    body: "A digital e-library, per-user and institutional cloud storage, git-like versioning for learning resources, and permissioned sharing with expiry and access logs.",
  },
  {
    title: "Office & developer tools",
    body: "In-browser documents, spreadsheets and presentations with realtime collaboration, a browser-based code environment for computing classes, design tools, and an AI workspace for tutoring, writing and code assistance.",
  },
  {
    title: "Administration & analytics",
    body: "Sixteen categories of institution settings, a visual role editor with granular permissions, HR and payroll, transport and hostel management, platform-wide analytics, session control, searchable audit logs and a versioned public API.",
  },
  {
    title: "Safety & moderation",
    body: "Five-layer content review, CSAM detection on every upload, plagiarism and AI-content detection, a moderation queue with appeals, child-safety escalation for any teacher, and age-gated access. Details on the safety page.",
  },
  {
    title: "Games, 3D & simulations",
    body: "Interactive 3D campus maps and virtual tours, gamified learning modules, 3D data visualisations, physics, chemistry and biology simulations, and an architecture ready for AR in the browser.",
  },
];

export default function Platform() {
  return (
    <div className="flex min-h-full flex-col bg-white font-sans dark:bg-black">
      <SiteNavbar />
      <main className="flex-1">
        <PageHero
          eyebrow="Platform"
          title="Thirty-five modules, one system"
          lede="Every part of running an educational institution — academic, social, financial and administrative — designed as a first-class module with its own data model, access policies and benchmarks."
        />
        <div className="mx-auto max-w-6xl space-y-12 px-6 pb-20">
          {categories.map((c, i) => (
            <section
              key={c.title}
              className="grid gap-4 border-t border-zinc-200 pt-8 md:grid-cols-[64px_1fr] dark:border-zinc-800"
            >
              <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {c.title}
                </h2>
                <p className="mt-2 max-w-3xl leading-7 text-zinc-600 dark:text-zinc-400">
                  {c.body}
                </p>
              </div>
            </section>
          ))}
          <div className="rounded-2xl bg-indigo-600 px-8 py-10 text-center">
            <h2 className="text-2xl font-bold text-white">
              See it priced for your institution
            </h2>
            <Link
              href="/pricing"
              className="mt-5 inline-block rounded-full bg-white px-7 py-3 text-base font-medium text-indigo-700 transition-colors hover:bg-indigo-50"
            >
              View pricing
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
