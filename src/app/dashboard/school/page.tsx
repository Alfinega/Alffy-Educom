import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getSchoolStats } from "@/lib/dashboard-stats";
import { ComingSoon, Hero, Panel, StatCard, TwoFactorNudge } from "@/components/dashboard";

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
  const staffCount =
    stats?.byRole
      .filter((r) =>
        ["hod", "teacher", "institution_admin"].includes(r.role ?? "")
      )
      .reduce((n, r) => n + r._count, 0) ?? 0;

  return (
    <>
      <Hero
        eyebrow={institution ? institution.name : "School overview"}
        title={`Welcome back, ${session.user.name.split(" ")[0]}`}
        body={
          institution
            ? "Track enrolment momentum, monitor people and daily operations, and steer your school toward stronger outcomes."
            : "Your account is not attached to an institution yet — ask your administrator."
        }
        badge={institution ? `${stats?.total ?? 0} people on roll` : undefined}
      />
      {!session.user.twoFactorEnabled ? <TwoFactorNudge /> : null}
      {institution && stats ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="People"
              value={String(stats.total)}
              sub="total on roll"
              icon="users"
            />
            <StatCard
              label="Staff"
              value={String(staffCount)}
              sub="teaching + admin"
              icon="grad"
            />
            <StatCard
              label="Students"
              value={String(
                stats.byRole.find((r) => r.role === "student")?._count ?? 0
              )}
              sub="enrolled learners"
              icon="book"
            />
            <StatCard
              label="Active sessions"
              value={String(stats.sessions)}
              sub="online now"
              icon="bolt"
            />
          </div>
          <Panel title="Newest members">
            <ul className="space-y-2.5">
              {stats.newest.map((u) => (
                <li key={u.email} className="text-sm">
                  <span className="font-medium text-zinc-100">{u.name}</span>{" "}
                  <span className="text-zinc-500">
                    {(u.role ?? "student").replaceAll("_", " ")}
                  </span>
                </li>
              ))}
              {stats.newest.length === 0 ? (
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
