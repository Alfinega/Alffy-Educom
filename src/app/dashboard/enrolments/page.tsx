import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { Hero, Panel, StatCard } from "@/components/dashboard";
import { getEnrolmentStats } from "@/lib/dashboard-stats";

export const dynamic = "force-dynamic";

const ALLOWED = [
  "system_master",
  "system_admin",
  "institution_admin",
  "hod",
  "teacher",
  "student",
  "parent",
] as const;

export default async function EnrolmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await requireSession([...ALLOWED]);
  const role = session.user.role as string;
  const institutionId = (
    session.user as { institutionId?: string | null }
  ).institutionId;
  const { status } = await searchParams;

  const privileged = role === "system_master" || role === "system_admin";
  const where: Record<string, unknown> = {};
  if (!privileged) {
    if (!institutionId) {
      return (
        <Hero
          eyebrow="Enrolments"
          title="No institution attached"
          body="Ask your administrator to attach your account to an institution."
        />
      );
    }
    where.institutionId = institutionId;
  } else if (institutionId) {
    where.institutionId = institutionId;
  }
  if (status) where.status = status;
  if (role === "student") where.studentId = session.user.id;

  const [items, stats] = await Promise.all([
    db.enrolment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        class: { select: { name: true, section: true } },
        student: { select: { name: true, email: true } },
      },
    }),
    institutionId || privileged
      ? getEnrolmentStats(
          (where.institutionId as string) ?? institutionId ?? ""
        ).catch(() => null)
      : Promise.resolve(null),
  ]);

  const canCreate = role !== "parent";

  return (
    <>
      <Hero
        eyebrow="Enrolment flow"
        title="Student enrolments"
        body="Six-step wizard records (basic info → admission → parents → health & academic → logistics & finance → documents & consent) with DRAFT → CONSENT_GIVEN → ACTIVE lifecycle."
        badge={stats ? `${stats.total} records · ${stats.active} active` : undefined}
        action={
          canCreate ? (
            <Link
              href="/dashboard/enrolments/new"
              className="rounded-xl bg-violet-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-400"
            >
              New enrolment
            </Link>
          ) : undefined
        }
      />
      {stats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total" value={String(stats.total)} sub="records" icon="grad" />
          <StatCard label="Active" value={String(stats.active)} sub="learning now" icon="bolt" />
          <StatCard label="Drafts" value={String(stats.drafts)} sub="wizard in progress" icon="book" />
          <StatCard
            label="Applications pending"
            value={String(stats.pendingApps)}
            sub="in the pipeline"
            icon="users"
          />
        </div>
      ) : null}
      <Panel
        title="Records"
        action={
          <div className="flex gap-2 text-xs">
            <Link href="/dashboard/enrolments" className="rounded-lg bg-white/5 px-2.5 py-1 text-zinc-300 hover:bg-white/10">
              All
            </Link>
            <Link href="/dashboard/enrolments?status=ACTIVE" className="rounded-lg bg-white/5 px-2.5 py-1 text-zinc-300 hover:bg-white/10">
              Active
            </Link>
            <Link href="/dashboard/enrolments?status=DRAFT" className="rounded-lg bg-white/5 px-2.5 py-1 text-zinc-300 hover:bg-white/10">
              Drafts
            </Link>
          </div>
        }
      >
        {items.length === 0 ? (
          <p className="text-sm text-zinc-400">
            No enrolment records yet.{" "}
            {canCreate ? (
              <Link href="/dashboard/enrolments/new" className="text-violet-300 underline">
                Open the first DRAFT
              </Link>
            ) : null}
            .
          </p>
        ) : (
          <ul className="divide-y divide-white/5">
            {items.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <Link
                    href={`/dashboard/enrolments/${e.id}`}
                    className="block truncate font-medium text-zinc-100 hover:text-violet-300"
                  >
                    {e.student?.name ?? "Unlinked student"} · {e.studentIdNumber}
                  </Link>
                  <p className="mt-0.5 truncate text-xs text-zinc-500">
                    {e.class ? `${e.class.name}${e.class.section ? ` ${e.class.section}` : ""} · ` : ""}
                    {e.status.replaceAll("_", " ")}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-white/5 px-2.5 py-1 text-xs font-semibold text-zinc-300 ring-1 ring-white/10">
                  {e.status.replaceAll("_", " ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
