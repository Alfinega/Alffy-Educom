import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { redirect } from "next/navigation";
import { termsOf, streamsOf, streamLabel, visibleStreamIds } from "@/lib/queries";
import { classResults } from "@/lib/results";
import { gradeFor } from "@/lib/grading";
import { gradingFor } from "@/lib/grade-scales";
import { usesMarks } from "@/lib/curriculum";
import Link from "next/link";
import { PrintButton } from "@/components/print-button";
import { lscReportCard } from "@/lib/lsc-report-data";
import { LscCard } from "./lsc-card";
import { idParam } from "@/lib/ids";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Report card") };
}

export default async function ReportCard({ params, searchParams }: PageProps<"/reports/[studentId]">) {
  const { t } = await getT();
  const ctx = await requireCtx();
  const studentId = idParam((await params).studentId);
  const { term: termParam } = await searchParams;
  const st = await db.query.students.findFirst({ where: and(eq(s.students.id, studentId), eq(s.students.schoolId, ctx.school.id)) });
  if (!st) notFound();

  // Access: staff/admin with students.view (scoped), or a parent linked to this child (relational scope).
  let allowed = false;
  if (ctx.perms.has("students.view")) allowed = true;
  else if (ctx.perms.has("portal")) {
    const link = await db.select().from(s.studentGuardians).innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
      .where(and(eq(s.studentGuardians.studentId, st.id), eq(s.guardians.userId, ctx.user.id)));
    allowed = link.length > 0 || st.userId === ctx.user.id;
  }
  if (!allowed) redirect("/denied");

  const terms = await termsOf(ctx.school.id);
  const term = terms.find((t) => t.id === termParam) ?? terms.find((t) => t.isActive);
  if (!term) notFound();
  const enrol = await db.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.yearId, term.yearId)), orderBy: desc(s.enrolments.admittedOn) });
  if (!enrol) notFound();
  if (ctx.perms.has("students.view") && !ctx.perms.has("portal")) {
    const visible = await visibleStreamIds(ctx);
    if (visible && !visible.includes(enrol.streamId)) notFound();
  }
  const stream = (await streamsOf(ctx.school.id)).find((x) => x.id === enrol.streamId);
  if (!stream) notFound();
  const { scale, passMark } = gradingFor(ctx.school.settings.grading, stream.levelId);
  // Lower Secondary Curriculum: no position, GPA, pass mark or A to F grade; topic scores 0 to 3 from the competency gradebook.
  const marks = usesMarks(stream.curriculum);
  const courseworkWeight = ctx.school.settings.lsc?.courseworkWeight ?? 20;
  const results = marks ? await classResults(ctx.school.id, enrol.streamId, [term.id], term.yearId, scale) : [];
  const me = results.find((r) => r.student.id === st.id) ?? { scores: [], average: null, gpa: null, position: null };
  const ranked = results.filter((r) => r.position != null).length;
  const lsc = marks ? null : await lscReportCard({ schoolId: ctx.school.id, studentId: st.id, streamId: stream.id, levelId: stream.levelId, term, courseworkWeight });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex justify-end gap-2 print:hidden"><Link className="btn-secondary" href={`/reports/${st.id}/transcript`}>{t("Transcript")}</Link><a className="btn-secondary" href={`/api/reports/pdf?term=${term.id}&student=${st.id}`}>{t("Download PDF")}</a><PrintButton /></div>
      <article className="card space-y-5 print:border-0 print:shadow-none">
        <header className="border-b border-stone-200 pb-4 text-center">
          <h1 className="text-xl font-bold uppercase tracking-wide">{ctx.school.name}</h1>
          {ctx.school.motto && <p className="text-sm italic text-stone-500">&ldquo;{ctx.school.motto}&rdquo;</p>}
          <p className="text-xs text-stone-500">{ctx.school.address} · {ctx.school.phone}</p>
          <h2 className="mt-3 text-sm font-semibold uppercase">{t("Report card ·")}{" "}{term.name}, {term.year}</h2>
        </header>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div><dt className="label">{t("Name")}</dt><dd>{st.firstName} {st.lastName}</dd></div>
          <div><dt className="label">{t("Student no.")}</dt><dd className="font-mono text-xs">{st.studentNo}</dd></div>
          <div><dt className="label">{t("Class")}</dt><dd>{streamLabel(stream)}</dd></div>
          <div><dt className="label">{t("House")}</dt><dd>{st.house ?? "–"}</dd></div>
          {st.lin && <div><dt className="label">LIN</dt><dd className="font-mono text-xs">{st.lin}</dd></div>}
        </dl>
        {lsc ? <LscCard {...lsc} courseworkWeight={courseworkWeight} /> : (
          <>
        <table className="table">
          <thead><tr><th>{t("Subject")}</th><th>{t("Mark")}</th>{marks && <><th>{t("Grade")}</th><th>{t("Remark")}</th></>}</tr></thead>
          <tbody>
            {me.scores.map((x) => { const g = gradeFor(x.total, scale); return (
              <tr key={x.code}><td>{x.subjectName}{x.category === "extra" && <span className="text-xs text-stone-400">{" "}{t("(not counted)")}</span>}</td>
                <td className={`tabular-nums ${marks && x.total != null && x.total < passMark ? "text-red-600" : ""}`}>{x.total}</td>{marks && <><td className="font-medium">{g?.grade}</td><td>{g?.remark ? t(g.remark) : null}</td></>}</tr>
            ); })}
            {!me.scores.length && <tr><td colSpan={marks ? 4 : 2} className="py-6 text-center text-stone-500">{t("No published results for this term yet.")}</td></tr>}
          </tbody>
        </table>
          <div className="grid grid-cols-3 gap-3 text-center text-sm">
            <div className="rounded-lg bg-stone-50 p-3"><div className="label">{t("Average")}</div><div className="text-lg font-semibold">{me.average ?? "–"}</div></div>
            <div className="rounded-lg bg-stone-50 p-3"><div className="label">GPA</div><div className="text-lg font-semibold">{me.gpa ?? "–"}</div></div>
            <div className="rounded-lg bg-stone-50 p-3"><div className="label">{t("Position")}</div><div className="text-lg font-semibold">{me.position ? `${me.position} of ${ranked}` : "–"}</div></div>
          </div>
          </>
        )}
        <div className="grid grid-cols-2 gap-8 pt-6 text-sm">
          <div className="border-t border-stone-300 pt-1 text-stone-500">{t("Class teacher")}</div>
          <div className="border-t border-stone-300 pt-1 text-stone-500">{t("Head teacher")}</div>
        </div>
      </article>
    </div>
  );
}
