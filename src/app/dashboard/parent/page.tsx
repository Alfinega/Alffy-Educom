import Link from "next/link";
import { requireSession } from "@/lib/session";
import { ComingSoon, Hero } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function ParentDashboard() {
  const session = await requireSession(["parent"]);
  return (
    <>
      <Hero
        eyebrow="Family"
        title={`Welcome back, ${session.user.name.split(" ")[0]}`}
        body="Your children's schooling, fees and consents — at a glance."
        badge="Guardian account"
      />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <h3 className="font-semibold text-zinc-100">Enrolments & consents</h3>
          <p className="mt-1 text-sm leading-6 text-zinc-400">
            Enrolment, data-privacy and media consents for your children live
            on their enrolment records.
          </p>
          <Link
            href="/dashboard/enrolments"
            className="mt-3 inline-block rounded-xl bg-white/10 px-3 py-1.5 text-sm text-zinc-100"
          >
            View enrolments
          </Link>
        </div>
        <div className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <h3 className="font-semibold text-zinc-100">Courses</h3>
          <p className="mt-1 text-sm leading-6 text-zinc-400">
            Browse the published catalog together with your children.
          </p>
          <Link
            href="/dashboard/courses"
            className="mt-3 inline-block rounded-xl bg-white/10 px-3 py-1.5 text-sm text-zinc-100"
          >
            Browse courses
          </Link>
        </div>
        <ComingSoon
          title="Fees & payments"
          body="Invoices, receipts and payment history — arrives with fees & billing."
        />
        <ComingSoon
          title="Messages"
          body="Direct line to teachers and school admins — arrives with communication."
        />
      </div>
    </>
  );
}
