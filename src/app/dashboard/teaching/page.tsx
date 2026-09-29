import Link from "next/link";
import { requireSession } from "@/lib/session";
import { ComingSoon, Hero, TwoFactorNudge } from "@/components/dashboard";
import { ACCENT } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function StaffDashboard() {
  const session = await requireSession(["hod", "teacher"]);
  return (
    <>
      <Hero
        eyebrow="Teaching"
        title={`Welcome back, ${session.user.name.split(" ")[0]}`}
        body="Your classes, marking and attendance for today — everything you need before the first bell."
        action={
          <Link
            href="/dashboard/settings"
            className={`rounded-full px-6 py-2.5 text-sm font-medium transition-colors ${ACCENT}`}
          >
            My account
          </Link>
        }
      />
      {!session.user.twoFactorEnabled ? <TwoFactorNudge /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <h3 className="font-semibold text-zinc-100">Admissions & enrolments</h3>
          <p className="mt-1 text-sm leading-6 text-zinc-400">
            Review applications on the pipeline board and track enrolment
            records for your classes.
          </p>
          <div className="mt-3 flex gap-2 text-sm">
            <Link href="/dashboard/admissions" className="rounded-xl bg-violet-500 px-3 py-1.5 font-semibold text-white">
              Pipeline
            </Link>
            <Link href="/dashboard/enrolments" className="rounded-xl bg-white/10 px-3 py-1.5 text-zinc-100">
              Enrolments
            </Link>
          </div>
        </div>
        <div className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <h3 className="font-semibold text-zinc-100">Courses</h3>
          <p className="mt-1 text-sm leading-6 text-zinc-400">
            Publish courses, add modules and track seats from the catalog.
          </p>
          <Link
            href="/dashboard/courses"
            className="mt-3 inline-block rounded-xl bg-white/10 px-3 py-1.5 text-sm text-zinc-100"
          >
            Open catalog
          </Link>
        </div>
        <ComingSoon
          title="My classes"
          body="Timetable, class lists and quick attendance marking — arrives with the academic core."
        />
        <ComingSoon
          title="Marking queue"
          body="Assignments awaiting grades, rubrics and result publishing — arrives with the gradebook."
        />
      </div>
      <div className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
        <h2 className="text-lg font-semibold text-zinc-50">Safeguarding</h2>
        <p className="mt-2 text-sm leading-6 text-zinc-400">
          If you have a concern about a student, contact your safeguarding
          officer immediately. Escalations are instant and fully audited.
        </p>
      </div>
    </>
  );
}
