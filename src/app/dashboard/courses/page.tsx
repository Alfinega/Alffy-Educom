// Course catalog — browse PUBLISHED, manage as staff. Programs managed
// inline (create/publish) so a school can go from program → course → enrolment
// without leaving this page.
import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { Hero, Panel, StatCard } from "@/components/dashboard";
import { getCatalogStats } from "@/lib/dashboard-stats";
import { CourseCreateForm, ProgramCreateForm } from "./forms";
import { EnrolButton } from "./enrol-button";

export const dynamic = "force-dynamic";

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; programId?: string }>;
}) {
  const session = await requireSession([
    "system_master",
    "system_admin",
    "institution_admin",
    "hod",
    "teacher",
    "student",
    "parent",
  ]);
  const role = session.user.role as string;
  const privileged = role === "system_master" || role === "system_admin";
  const institutionId = (
    session.user as { institutionId?: string | null }
  ).institutionId;
  const { q, programId } = await searchParams;
  const staff = ["system_master", "system_admin", "institution_admin", "hod", "teacher"].includes(role);

  const where: Record<string, unknown> = {};
  if (!privileged) {
    if (!institutionId) {
      return (
        <Hero
          eyebrow="Course catalog"
          title="No institution attached"
          body="Ask your administrator to attach your account to an institution."
        />
      );
    }
    where.institutionId = institutionId;
  }
  if (!staff) where.status = "PUBLISHED";
  if (programId) where.programId = programId;
  if (q) {
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { code: { contains: q, mode: "insensitive" } },
    ];
  }

  const [courses, programs, stats] = await Promise.all([
    db.course.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        program: { select: { name: true } },
        _count: { select: { enrolments: true, modules: true } },
      },
    }),
    db.program.findMany({
      where: privileged
        ? {}
        : { institutionId: institutionId! },
      orderBy: { name: "asc" },
      take: 100,
    }),
    institutionId
      ? getCatalogStats(institutionId).catch(() => null)
      : Promise.resolve(null),
  ]);

  return (
    <>
      <Hero
        eyebrow="Course catalog"
        title="Courses & programs"
        body="Programs group courses; courses carry modules, capacity and enrolments. Students self-enrol into PUBLISHED courses."
        badge={stats ? `${stats.published} published · ${stats.courseEnrolments} enrolments` : undefined}
      />
      {stats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Courses" value={String(stats.courses)} sub="total" icon="book" />
          <StatCard label="Published" value={String(stats.published)} sub="open to browse" icon="bolt" />
          <StatCard label="Programs" value={String(stats.programs)} sub="groupings" icon="building" />
          <StatCard label="Enrolments" value={String(stats.courseEnrolments)} sub="seats taken" icon="users" />
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel
            title="Courses"
            action={
              <form action="/dashboard/courses" className="flex gap-2">
                <input
                  name="q"
                  defaultValue={q ?? ""}
                  placeholder="Search code or title"
                  className="rounded-lg bg-white/5 px-2.5 py-1 text-xs text-zinc-100 ring-1 ring-white/10"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-zinc-100"
                >
                  Search
                </button>
              </form>
            }
          >
            {courses.length === 0 ? (
              <p className="text-sm text-zinc-400">
                No courses yet{staff ? " — create the first one on the right." : "."}
              </p>
            ) : (
              <ul className="divide-y divide-white/5">
                {courses.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/dashboard/courses/${c.id}`}
                        className="block truncate font-medium text-zinc-100 hover:text-violet-300"
                      >
                        {c.code} · {c.title}
                      </Link>
                      <p className="mt-0.5 truncate text-xs text-zinc-500">
                        {c.program?.name ?? "No program"} · {c.status} ·{" "}
                        {c._count.enrolments} enrolled · {c._count.modules} modules
                        {c.capacity ? ` · cap ${c.capacity}` : ""}
                      </p>
                    </div>
                    {role === "student" && c.status === "PUBLISHED" ? (
                      <EnrolButton id={c.id} />
                    ) : (
                      <span className="shrink-0 rounded-full bg-white/5 px-2.5 py-1 text-xs font-semibold text-zinc-300 ring-1 ring-white/10">
                        {c.status}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Programs">
            {programs.length === 0 ? (
              <p className="text-sm text-zinc-400">No programs yet.</p>
            ) : (
              <ul className="divide-y divide-white/5">
                {programs.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={`/dashboard/courses?programId=${p.id}`}
                        className="block truncate text-sm font-medium text-zinc-100 hover:text-violet-300"
                      >
                        {p.name}
                      </Link>
                      <p className="text-xs text-zinc-500">
                        {p.slug} · {p.status}
                        {p.stage ? ` · ${p.stage}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <div className="space-y-4">
          {staff ? (
            <>
              <Panel title="New course">
                <CourseCreateForm programs={programs.map((p) => ({ id: p.id, name: p.name }))} />
              </Panel>
              <Panel title="New program">
                <ProgramCreateForm />
              </Panel>
            </>
          ) : (
            <Panel title="How enrolment works">
              <p className="text-sm leading-6 text-zinc-400">
                Pick a PUBLISHED course and press Enrol. Your seat shows on the
                course page; withdraw any time before completion. Parents
                purchase for children in the marketplace phase.
              </p>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
