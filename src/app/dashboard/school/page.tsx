import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getCatalogStats, getEnrolmentStats, getSchoolStats } from "@/lib/dashboard-stats";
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
  const [enrolStats, catalogStats] = institutionId
    ? await Promise.all([
        getEnrolmentStats(institutionId).catch(() => null),
        getCatalogStats(institutionId).catch(() => null),
      ])
    : [null, null];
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
        <Panel
          title="Enrolment pipeline"
          action={
            <Link
              href="/dashboard/admissions"
              className="rounded-lg bg-violet-500 px-2.5 py-1 text-xs font-semibold text-white"
            >
              Open board
            </Link>
          }
        >
          {enrolStats ? (
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-2xl font-bold text-zinc-50">{enrolStats.total}</p>
                <p className="text-xs text-zinc-500">records</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-zinc-50">{enrolStats.active}</p>
                <p className="text-xs text-zinc-500">active</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-zinc-50">{enrolStats.pendingApps}</p>
                <p className="text-xs text-zinc-500">apps pending</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">No enrolment data yet.</p>
          )}
          <Link href="/dashboard/enrolments" className="mt-3 inline-block text-sm text-violet-300 underline">
            View all enrolments
          </Link>
        </Panel>
        <Panel
          title="Course catalog"
          action={
            <Link
              href="/dashboard/courses"
              className="rounded-lg bg-violet-500 px-2.5 py-1 text-xs font-semibold text-white"
            >
              Open catalog
            </Link>
          }
        >
          {catalogStats ? (
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-2xl font-bold text-zinc-50">{catalogStats.published}</p>
                <p className="text-xs text-zinc-500">published</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-zinc-50">{catalogStats.programs}</p>
                <p className="text-xs text-zinc-500">programs</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-zinc-50">{catalogStats.courseEnrolments}</p>
                <p className="text-xs text-zinc-500">seats taken</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">No catalog data yet.</p>
          )}
        </Panel>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <ComingSoon
          title="Fees outstanding"
          body="Invoices, receipts and per-class fee tracking — arrives with fees & billing."
        />
        <ComingSoon
          title="Timetable & attendance"
          body="Auto-scheduling, geo+QR attendance and gradebook — arrives with the academic core."
        />
      </div>
    </>
  );
}
