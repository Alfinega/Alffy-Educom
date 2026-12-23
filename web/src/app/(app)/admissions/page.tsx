import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { StatusForm } from "./status-form";
import { getT } from "@/lib/i18n";
import { getLoc } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Admissions") };
}

const STATUSES = ["applied", "under_review", "docs_missing", "interview_set", "interview_done", "payment_pending", "enrolled", "rejected"] as const;
const statusLabel = valueLabel;

export default async function Admissions({ searchParams }: PageProps<"/admissions">) {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("admissions.manage");
  requireModule(ctx, "admissions");
  const { status } = await searchParams;
  const filter = STATUSES.find((x) => x === status);
  const all = await db
    .select({ app: s.applications, level: s.levels.name })
    .from(s.applications)
    .leftJoin(s.levels, eq(s.levels.id, s.applications.levelId))
    .where(eq(s.applications.schoolId, ctx.school.id))
    .orderBy(desc(s.applications.createdAt));
  const counts = Object.fromEntries(STATUSES.map((x) => [x, all.filter((r) => r.app.status === x).length]));
  const decided = counts.enrolled + counts.rejected;
  const rows = filter ? all.filter((r) => r.app.status === filter) : all;
  const tiles = [
    { label: "New", value: counts.applied },
    { label: "In review", value: counts.under_review + counts.docs_missing },
    { label: "Interviews", value: counts.interview_set + counts.interview_done },
    { label: "Accepted", value: counts.payment_pending + counts.enrolled },
    { label: "Success rate", value: decided ? `${Math.round((counts.enrolled / decided) * 100)}%` : "–" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="h1">{t("Admissions")}</h1>
          <p className="muted">{t("Application → Review → Interview → Decision → Enrolment")}</p>
        </div>
        <Link href="/admissions/new" className="btn">{t("New application")}</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {tiles.map((tile) => (
          <div key={tile.label} className="card py-4">
            <div className="text-xs uppercase tracking-wide text-stone-500">{t(tile.label)}</div>
            <div className="mt-1 text-xl font-semibold">{tile.value}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/admissions" className={`badge ${!filter ? "bg-brand-100 text-brand-700" : ""}`}>{t("All (")}{all.length})</Link>
        {STATUSES.map((x) => (
          <Link key={x} href={`/admissions?status=${x}`} className={`badge ${filter === x ? "bg-brand-100 text-brand-700" : ""}`}>
            {t(statusLabel(x))} ({counts[x]})
          </Link>
        ))}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("Ref")}</th><th>{t("Applicant")}</th><th>{t("Class")}</th><th>{t("Guardian")}</th><th>{t("Status")}</th><th>{t("Next step")}</th></tr></thead>
          <tbody>
            {rows.map(({ app, level }) => (
              <tr key={app.id}>
                <td className="font-mono text-xs">{app.ref}</td>
                <td className="font-medium">{app.applicantName}</td>
                <td>{level}</td>
                <td className="text-xs">{app.data.guardian?.name}<br /><span className="text-stone-500">{app.data.guardian?.phone}</span></td>
                <td>
                  <span className="badge">{t(statusLabel(app.status))}</span>
                  {app.interviewAt && app.status === "interview_set" && (
                    <div className="mt-1 text-xs text-stone-500">{app.interviewAt.toLocaleString(loc, { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" })}</div>
                  )}
                </td>
                <td>
                  {app.status === "enrolled" ? (
                    app.studentId && <Link className="text-sm text-brand-700 underline" href={`/students/${app.studentId}`}>{t("View student")}</Link>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <StatusForm id={app.id} status={app.status} />
                      {(app.status === "payment_pending" || app.status === "interview_done") && (
                        <Link href={`/students/new?application=${app.id}`} className="btn btn-sm w-fit">{t("Enrol student")}</Link>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="py-8 text-center text-stone-500">{t("No applications here yet.")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
