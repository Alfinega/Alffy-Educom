import { requireSession } from "@/lib/session";
import { ComingSoon, Panel, TwoFactorNudge } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function StaffDashboard() {
  const session = await requireSession(["hod", "staff"]);
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Welcome, {session.user.name.split(" ")[0]}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Your classes, marking and attendance for today.
        </p>
      </div>
      {!session.user.twoFactorEnabled ? <TwoFactorNudge /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <ComingSoon
          title="My classes"
          body="Timetable, class lists and quick attendance marking — arrives with the academic core."
        />
        <ComingSoon
          title="Marking queue"
          body="Assignments awaiting grades, rubrics and result publishing — arrives with the gradebook."
        />
      </div>
      <Panel title="Safeguarding">
        <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          If you have a concern about a student, use the child-safety override
          in the admin console or contact your safeguarding officer immediately.
          Escalations are instant and fully audited.
        </p>
      </Panel>
    </>
  );
}
