import Link from "next/link";
import { requireSession } from "@/lib/session";
import { ComingSoon, Hero } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function StudentDashboard() {
  const session = await requireSession(["student"]);
  return (
    <>
      <Hero
        eyebrow="Learning"
        title={`Welcome back, ${session.user.name.split(" ")[0]}`}
        body="Your courses, assignments and results — all in one place."
        badge="Learner account"
        action={
          <Link
            href="/dashboard/courses"
            className="rounded-full bg-violet-500 px-6 py-2.5 text-sm font-medium text-white"
          >
            Browse courses
          </Link>
        }
      />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <h3 className="font-semibold text-zinc-100">My enrolment</h3>
          <p className="mt-1 text-sm leading-6 text-zinc-400">
            Your enrolment record, consents and class placement live here.
          </p>
          <Link
            href="/dashboard/enrolments"
            className="mt-3 inline-block rounded-xl bg-white/10 px-3 py-1.5 text-sm text-zinc-100"
          >
            View my enrolment
          </Link>
        </div>
        <ComingSoon
          title="Assignments & results"
          body="Due work, submitted work and published grades — arrives with the academic core."
        />
        <ComingSoon
          title="Timetable"
          body="Today's classes and upcoming events — arrives with scheduling."
        />
        <ComingSoon
          title="Messages"
          body="Chat with teachers and classmates — arrives with communication."
        />
      </div>
    </>
  );
}
