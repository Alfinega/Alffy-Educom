import { requireSession } from "@/lib/session";
import { ComingSoon } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function StudentDashboard() {
  const session = await requireSession(["student"]);
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Welcome, {session.user.name.split(" ")[0]}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Your learning, all in one place.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <ComingSoon
          title="My courses"
          body="Enrolled courses, lessons and progress — arrives with the course catalog."
        />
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
