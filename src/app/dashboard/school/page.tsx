import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getSchoolStats } from "@/lib/dashboard-stats";
import { ComingSoon, Panel, StatCard, TwoFactorNudge } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function SchoolDashboard() {
  const session = await requireSession([
    "system_master",
    "system_admin",
    "institution_admin",
  ]);
  const institutionId = (session.user as { institutionId?: string | null })
    .institutionId;
  const institution = institutionId
    ? await db.institution.findUnique({ where: { id: institutionId } })
    : null;
  const stats = institutionId ? await getSchoolStats(institutionId) : null;
  const { total, byRole, sessions, newest } = stats ?? {
    total: 0,
    byRole: [],
    sessions: 0,
    newest: [],
  };

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          {institution ? institution.name : "School overview"}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {institution
            ? `Admissions, people and daily operations`
            : "Your account is not attached to an institution yet — ask your administrator."}
        </p>
      </div>
      {!session.user.twoFactorEnabled ? <TwoFactorNudge /> : null}
      {institution ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="People" value={String(total)} />
            <StatCard label="Active sessions" value={String(sessions)} />
            <StatCard
              label="Staff"
              value={String(
                byRole
                  .filter((r) =>
                    ["hod", "staff", "institution_admin"].includes(r.role ?? "")
                  )
                  .reduce((n, r) => n + r._count, 0)
              )}
            />
            <StatCard
              label="Students"
              value={String(
                byRole.find((r) => r.role === "student")?._count ?? 0
              )}
            />
          </div>
          <Panel title="Newest members">
            <ul className="space-y-2">
              {newest.map((u) => (
                <li key={u.email} className="text-sm text-zinc-700 dark:text-zinc-300">
                  <span className="font-medium">{u.name}</span>{" "}
                  <span className="text-zinc-500">
                    {(u.role ?? "student").replaceAll("_", " ")}
                  </span>
                </li>
              ))}
              {newest.length === 0 ? (
                <li className="text-sm text-zinc-500">No members yet.</li>
              ) : null}
            </ul>
          </Panel>
        </>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        <ComingSoon
          title="Enrolment pipeline"
          body="Applications moving through review, interview, decision and enrolment — arrives with the enrolment flow."
        />
        <ComingSoon
          title="Fees outstanding"
          body="Invoices, receipts and per-class fee tracking — arrives with fees & billing."
        />
      </div>
    </>
  );
}
