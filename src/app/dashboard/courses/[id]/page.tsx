// Course detail — modules, enrolments, publish/archive, enrol/withdraw.
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { Hero, Panel } from "@/components/dashboard";
import { CourseManage } from "./manage";

export const dynamic = "force-dynamic";

export default async function CourseDetail({
  params,
}: {
  params: Promise<{ id: string }>;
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
  const { id } = await params;
  const role = session.user.role as string;
  const course = await db.course.findUnique({
    where: { id },
    include: {
      program: true,
      modules: { orderBy: { position: "asc" } },
      enrolments: {
        include: { student: { select: { id: true, name: true, email: true } } },
        orderBy: { enrolledAt: "desc" },
        take: 100,
      },
    },
  });
  if (!course) {
    return <Hero eyebrow="Courses" title="Not found" body="No such course." />;
  }
  const privileged = role === "system_master" || role === "system_admin";
  const institutionId = (session.user as { institutionId?: string | null }).institutionId;
  if (!privileged && course.institutionId !== institutionId) {
    return <Hero eyebrow="Courses" title="Forbidden" body="Different institution." />;
  }
  const staff = ["system_master", "system_admin", "institution_admin", "hod", "teacher"].includes(role);
  if (course.status !== "PUBLISHED" && !staff) {
    return <Hero eyebrow="Courses" title="Forbidden" body="This course is not published." />;
  }
  const mine = course.enrolments.find((e) => e.studentId === session.user.id);

  return (
    <>
      <Hero
        eyebrow={`${course.code} · ${course.status}`}
        title={course.title}
        body={course.description ?? (course.program ? `Part of ${course.program.name}.` : "No description yet.")}
        badge={`${course.enrolments.length} enrolled${course.capacity ? ` / cap ${course.capacity}` : ""} · ${course.modules.length} modules`}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel title="Modules">
            {course.modules.length === 0 ? (
              <p className="text-sm text-zinc-400">
                No modules yet{staff ? " — add them below." : "."}
              </p>
            ) : (
              <ol className="space-y-2">
                {course.modules.map((m, i) => (
                  <li key={m.id} className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/10">
                    <p className="text-sm font-medium text-zinc-100">
                      {i + 1}. {m.title}
                    </p>
                    {m.content ? (
                      <p className="mt-1 text-sm leading-6 text-zinc-400">{m.content}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          <Panel title={`Enrolments (${course.enrolments.length})`}>
            {course.enrolments.length === 0 ? (
              <p className="text-sm text-zinc-400">No enrolments yet.</p>
            ) : (
              <ul className="divide-y divide-white/5">
                {course.enrolments.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="text-zinc-100">
                      {e.student.name}{" "}
                      <span className="text-zinc-500">· {e.student.email}</span>
                    </span>
                    <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs text-zinc-300 ring-1 ring-white/10">
                      {e.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <div className="space-y-4">
          <CourseManage
            id={course.id}
            status={course.status}
            role={role}
            mineStatus={mine?.status ?? null}
            modules={course.modules.map((m) => ({ title: m.title, content: m.content ?? "" }))}
          />
        </div>
      </div>
    </>
  );
}
