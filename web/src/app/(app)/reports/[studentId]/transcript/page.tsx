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

export const metadata: Metadata = { title: "Transcript" };

/** A student's published results for every term on record (C-EDU-016). Same access as the report card. */
export default async function Transcript({ params }: PageProps<"/reports/[studentId]/transcript">) {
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

  const [terms, streams] = await Promise.all([termsOf(ctx.school.id), streamsOf(ctx.school.id)]);
  const streamName = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const { scale } = ctx.school.settings.grading;
  const today = new Date().toISOString().slice(0, 10);
  const lines: TermLine[] = [];
  for (const t of terms) {
    const e = latestByYear.get(t.yearId);
    if (!e || t.startsOn > today) continue;
    const results = await classResults(ctx.school.id, e.streamId, [t.id], t.yearId, scale);
    const me = results.find((r) => r.student.id === st.id);
    if (!me) continue;
    lines.push({
      yearId: t.yearId, year: t.year, termName: t.name, termNumber: t.number, className: streamName.get(e.streamId) ?? "",
      average: me.average, gpa: me.gpa, position: me.position, classSize: results.filter((r) => r.position != null).length,
      subjects: me.scores.map((x) => ({ name: x.subjectName, code: x.code, total: x.total, grade: gradeFor(x.total, scale)?.grade ?? null, counted: x.category !== "extra" })),
    });
  }
  const yearOrder = [...new Map([...terms].reverse().map((t) => [t.yearId, t.year])).keys()];
  const t = transcriptSummary(lines, yearOrder);
  const issued = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kampala" });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex justify-between print:hidden">
        <Link href={`/reports/${st.id}`} className="text-sm text-stone-500">← Report card</Link>
        <PrintButton />
      </div>
      <article className="card space-y-5 print:border-0 print:shadow-none">
        <header className="border-b border-stone-200 pb-4 text-center">
          <h1 className="text-xl font-bold uppercase tracking-wide">{ctx.school.name}</h1>
          {ctx.school.motto && <p className="text-sm italic text-stone-500">&ldquo;{ctx.school.motto}&rdquo;</p>}
          <p className="text-xs text-stone-500">{ctx.school.address} · {ctx.school.phone}</p>
          <h2 className="mt-3 text-sm font-semibold uppercase">Academic transcript</h2>
        </header>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div><dt className="label">Name</dt><dd>{st.firstName} {st.lastName}</dd></div>
          <div><dt className="label">Student no.</dt><dd className="font-mono text-xs">{st.studentNo}</dd></div>
          <div><dt className="label">Overall average</dt><dd>{t.average ?? "–"}</dd></div>
          <div><dt className="label">Overall GPA</dt><dd>{t.gpa ?? "–"}</dd></div>
        </dl>
        {t.years.map((y) => (
          <section key={y.yearId} className="space-y-2 break-inside-avoid">
            <h3 className="font-semibold">{y.year} · {y.className}
              <span className="ml-2 text-sm font-normal text-stone-500">year average {y.average ?? "–"}, GPA {y.gpa ?? "–"}</span></h3>
            {y.terms.map((term) => (
              <div key={term.termName} className="overflow-x-auto">
                <table className="table text-xs">
                  <thead><tr><th className="w-1/2">{term.termName}</th><th>Mark</th><th>Grade</th></tr></thead>
                  <tbody>
                    {term.subjects.map((x) => (
                      <tr key={x.code}><td>{x.name}{!x.counted && <span className="text-stone-400"> (not counted)</span>}</td><td className="tabular-nums">{x.total ?? "–"}</td><td>{x.grade ?? "–"}</td></tr>
                    ))}
                    {!term.subjects.length && <tr><td colSpan={3} className="text-stone-500">No published results.</td></tr>}
                    <tr className="font-medium"><td>Term average {term.average ?? "–"} · GPA {term.gpa ?? "–"}</td><td colSpan={2}>{term.position ? `Position ${term.position} of ${term.classSize}` : ""}</td></tr>
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        ))}
        {!t.years.length && <p className="text-center text-sm text-stone-500">No published results on record yet.</p>}
        <p className="text-xs text-stone-500">Published results only. Averages count each term with results once; subjects marked &quot;not counted&quot; are left out. Issued {issued}.</p>
        <div className="grid grid-cols-2 gap-8 pt-6 text-sm">
          <div className="border-t border-stone-300 pt-1 text-stone-500">Head teacher</div>
          <div className="border-t border-stone-300 pt-1 text-stone-500">School stamp</div>
        </div>
      </article>
    </div>
  );
}
