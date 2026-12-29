import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { termsOf, streamsOf, streamLabel, visibleStreamIds } from "@/lib/queries";
import { classResults } from "@/lib/results";
import { gradeFor } from "@/lib/grading";
import { transcriptSummary, type TermLine } from "@/lib/transcript";
import { PrintButton } from "@/components/print-button";
import { idParam } from "@/lib/ids";
import { gradingFor, scaleKey } from "@/lib/grade-scales";
import { usesMarks } from "@/lib/curriculum";
import { lscTranscriptYear, unebResultsOf } from "@/lib/lsc-report-data";
import { UNEB_RESULTS, unebGradeLabel, type LscYear } from "@/lib/lsc-report";
import { fill } from "@/lib/i18n-dict";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Transcript") };
}

/**
 * A student's published results for every term on record (C-EDU-016). Same access as the report card.
 * Years in a Lower Secondary Curriculum class show each subject's year level out of 3 and the projects instead of marks,
 * with no GPA or position (C-EDU-024); UNEB's UCE results, once a school records them, come last as their own section.
 */
export default async function Transcript({ params }: PageProps<"/reports/[studentId]/transcript">) {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requireCtx();
  const studentId = idParam((await params).studentId);
  const st = await db.query.students.findFirst({ where: and(eq(s.students.id, studentId), eq(s.students.schoolId, ctx.school.id)) });
  if (!st) notFound();

  let allowed = false;
  if (ctx.perms.has("students.view")) allowed = true;
  else if (ctx.perms.has("portal")) {
    const link = await db.select().from(s.studentGuardians).innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
      .where(and(eq(s.studentGuardians.studentId, st.id), eq(s.guardians.userId, ctx.user.id)));
    allowed = link.length > 0 || st.userId === ctx.user.id;
  }
  if (!allowed) redirect("/denied");

  const enrols = await db.select().from(s.enrolments).where(and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.schoolId, ctx.school.id))).orderBy(desc(s.enrolments.admittedOn));
  if (!enrols.length) notFound();
  // Staff limited to some classes see transcripts of students now in those classes.
  if (ctx.perms.has("students.view") && !ctx.perms.has("portal")) {
    const visible = await visibleStreamIds(ctx);
    if (visible && !visible.includes(enrols[0].streamId)) notFound();
  }
  const latestByYear = new Map<string, (typeof enrols)[number]>();
  for (const e of enrols) if (!latestByYear.has(e.yearId)) latestByYear.set(e.yearId, e);

  const [terms, streams, uneb] = await Promise.all([termsOf(ctx.school.id), streamsOf(ctx.school.id), unebResultsOf(st.id)]);
  const streamOf = new Map(streams.map((x) => [x.id, x]));
  const streamName = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const courseworkWeight = ctx.school.settings.lsc?.courseworkWeight ?? 20;
  const today = new Date().toISOString().slice(0, 10);
  const lines: TermLine[] = [];
  const lscYears: LscYear[] = [];
  const lscDone = new Set<string>();
  for (const t of terms) {
    const e = latestByYear.get(t.yearId);
    if (!e || t.startsOn > today) continue;
    // A year in a Lower Secondary Curriculum class: the level's curriculum decides (marks are refused for those classes).
    if (!usesMarks(streamOf.get(e.streamId)?.curriculum)) {
      if (!lscDone.has(t.yearId)) {
        lscDone.add(t.yearId);
        const y = await lscTranscriptYear({ studentId: st.id, yearId: t.yearId, year: t.year, className: streamName.get(e.streamId) ?? "", courseworkWeight });
        if (y.subjects.length || y.projects.length) lscYears.push(y);
      }
      continue;
    }
    const { grading } = ctx.school.settings;
    const levelId = streamOf.get(e.streamId)?.levelId;
    const { scale } = gradingFor(grading, levelId);
    const results = await classResults(ctx.school.id, e.streamId, [t.id], t.yearId, scale);
    const me = results.find((r) => r.student.id === st.id);
    if (!me) continue;
    lines.push({
      yearId: t.yearId, year: t.year, termName: t.name, termNumber: t.number, className: streamName.get(e.streamId) ?? "",
      average: me.average, gpa: me.gpa, scale: scaleKey(grading, levelId), position: me.position, classSize: results.filter((r) => r.position != null).length,
      subjects: me.scores.map((x) => ({ name: x.subjectName, code: x.code, total: x.total, grade: gradeFor(x.total, scale)?.grade ?? null, counted: x.category !== "extra" })),
    });
  }
  const yearOrder = [...new Map([...terms].reverse().map((t) => [t.yearId, t.year])).keys()];
  const sum = transcriptSummary(lines, yearOrder);
  const lscOrdered = yearOrder.map((id) => lscYears.find((y) => y.yearId === id)).filter((y): y is LscYear => !!y);
  const f1 = (n: number | null) => (n == null ? "–" : n.toFixed(1));
  const issued = new Date().toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kampala" });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex justify-between print:hidden">
        <Link href={`/reports/${st.id}`} className="text-sm text-stone-500">{t("← Report card")}</Link>
        <PrintButton />
      </div>
      <article className="card space-y-5 print:border-0 print:shadow-none">
        <header className="border-b border-stone-200 pb-4 text-center">
          <h1 className="text-xl font-bold uppercase tracking-wide">{ctx.school.name}</h1>
          {ctx.school.motto && <p className="text-sm italic text-stone-500">&ldquo;{ctx.school.motto}&rdquo;</p>}
          <p className="text-xs text-stone-500">{ctx.school.address} · {ctx.school.phone}</p>
          <h2 className="mt-3 text-sm font-semibold uppercase">{t("Academic transcript")}</h2>
        </header>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div><dt className="label">{t("Name")}</dt><dd>{st.firstName} {st.lastName}</dd></div>
          <div><dt className="label">{t("Student no.")}</dt><dd className="font-mono text-xs">{st.studentNo}</dd></div>
          {st.lin && <div><dt className="label">LIN</dt><dd className="font-mono text-xs">{st.lin}</dd></div>}
          {st.unebIndexNo && <div><dt className="label">{t("UNEB index no.")}</dt><dd className="font-mono text-xs">{st.unebIndexNo}</dd></div>}
          {sum.years.length > 0 && <div><dt className="label">{t("Overall average")}</dt><dd>{sum.average ?? "–"}</dd></div>}
          {sum.years.length > 0 && !sum.mixedScales && <div><dt className="label">{t("Overall GPA")}</dt><dd>{sum.gpa ?? "–"}</dd></div>}
        </dl>
        {sum.years.map((y) => (
          <section key={y.yearId} className="space-y-2 break-inside-avoid">
            <h3 className="font-semibold">{y.year} · {y.className}
              <span className="ml-2 text-sm font-normal text-stone-500">{t("year average")}{" "}{y.average ?? "–"}{t(", GPA")}{" "}{y.gpa ?? "–"}</span></h3>
            {y.terms.map((term) => (
              <div key={term.termName} className="overflow-x-auto">
                <table className="table text-xs">
                  <thead><tr><th className="w-1/2">{term.termName}</th><th>{t("Mark")}</th><th>{t("Grade")}</th></tr></thead>
                  <tbody>
                    {term.subjects.map((x) => (
                      <tr key={x.code}><td>{x.name}{!x.counted && <span className="text-stone-400">{" "}{t("(not counted)")}</span>}</td><td className="tabular-nums">{x.total ?? "–"}</td><td>{x.grade ?? "–"}</td></tr>
                    ))}
                    {!term.subjects.length && <tr><td colSpan={3} className="text-stone-500">{t("No published results.")}</td></tr>}
                    <tr className="font-medium"><td>{t("Term average")}{" "}{term.average ?? "–"}{" "}{t("· GPA")}{" "}{term.gpa ?? "–"}</td><td colSpan={2}>{term.position ? fill(t("Position %s of %s"), term.position, term.classSize) : ""}</td></tr>
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        ))}
        {lscOrdered.map((y) => (
          <section key={y.yearId} className="space-y-2 break-inside-avoid" aria-label={`${y.year} ${y.className}`}>
            <h3 className="font-semibold">{y.year} · {y.className}
              <span className="ml-2 text-sm font-normal text-stone-500">{t("Lower Secondary Curriculum")}</span></h3>
            {y.subjects.length > 0 && (
              <table className="table text-xs">
                <thead><tr><th className="w-1/3">{t("Subject")}</th><th>{t("Topics scored")}</th><th>{t("Coursework")}</th><th>{t("End of year")}</th><th>{t("Level out of 3")}</th><th>{t("Descriptor")}</th></tr></thead>
                <tbody>{y.subjects.map((r) => (
                  <tr key={r.subjectId}><td>{r.name}</td><td className="tabular-nums">{r.topicsScored}</td><td className="tabular-nums">{f1(r.coursework)}</td><td className="tabular-nums">{f1(r.endOfYear)}</td>
                    <td className="tabular-nums font-medium">{f1(r.level)}{!r.complete && r.level != null && <span className="font-normal text-stone-500">{" "}{t("(incomplete)")}</span>}</td><td>{r.descriptor?.label ?? "–"}</td></tr>
                ))}</tbody>
              </table>
            )}
            {y.projects.length > 0 && (
              <table className="table text-xs">
                <thead><tr><th className="w-1/2">{t("Project")}</th><th>{t("Subject")}</th><th>{t("Score")}</th></tr></thead>
                <tbody>{y.projects.map((p) => (
                  <tr key={p.title}><td>{p.title}{p.forUneb && <span className="text-stone-500">{" "}{t("(sent to UNEB)")}</span>}</td><td>{p.subject ?? "–"}</td><td className="tabular-nums">{f1(p.score)}</td></tr>
                ))}</tbody>
              </table>
            )}
          </section>
        ))}
        {uneb.map(({ r, year }) => (
          <section key={r.id} className="space-y-2 break-inside-avoid rounded-lg border border-stone-200 p-3" aria-label={t("UNEB results")}>
            <h3 className="font-semibold">{t("UNEB Uganda Certificate of Education,")}{" "}{year}
              {r.indexNo && <span className="ml-2 font-mono text-xs font-normal text-stone-500">{t("Index")}{" "}{r.indexNo}</span>}</h3>
            {r.grades.length > 0 && (
              <table className="table text-xs">
                <thead><tr><th className="w-1/2">{t("Subject")}</th><th>{t("Code")}</th><th>{t("Grade")}</th></tr></thead>
                <tbody>{r.grades.map((g) => <tr key={g.subjectId}><td>{g.name}</td><td className="font-mono">{g.code}</td><td><b>{g.grade}</b> {unebGradeLabel(g.grade)}</td></tr>)}</tbody>
              </table>
            )}
            <p className="text-sm">{t("Project:")}{" "}{r.projectGrade ? <><b>{r.projectGrade}</b> {unebGradeLabel(r.projectGrade)}</> : "–"}</p>
            <p className="text-sm font-medium">{r.result ? UNEB_RESULTS[r.result as 1 | 2 | 3] : t("Result not recorded")}</p>
            <p className="text-xs text-stone-500">{t("As released by UNEB and recorded by the school. UNEB's own transcript and certificate are the official record.")}</p>
          </section>
        ))}
        {!sum.years.length && !lscOrdered.length && !uneb.length && <p className="text-center text-sm text-stone-500">{t("No published results on record yet.")}</p>}
        <p className="text-xs text-stone-500">{t("Published results only.")}{" "}{sum.years.length > 0 && <>{t("Averages count each term with results once; subjects marked \"not counted\" are left out.")}{" "}</>}{sum.mixedScales && <>{t("There is no overall GPA, because these years use different grade scales.")}{" "}</>}{lscOrdered.length > 0 && <>{t("Lower Secondary Curriculum years show each subject's level out of 3 (")}{courseworkWeight}{t("% coursework,")}{" "}{100 - courseworkWeight}{t("% end of year): 2.5 and above Outstanding, 1.5 to 2.4 Moderate, below 1.5 Basic; learners are not ranked.")}{" "}</>}{t("Issued")}{" "}{issued}.</p>
        <div className="grid grid-cols-2 gap-8 pt-6 text-sm">
          <div className="border-t border-stone-300 pt-1 text-stone-500">{t("Head teacher")}</div>
          <div className="border-t border-stone-300 pt-1 text-stone-500">{t("School stamp")}</div>
        </div>
      </article>
    </div>
  );
}
