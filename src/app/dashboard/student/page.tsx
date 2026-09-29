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
      />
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
