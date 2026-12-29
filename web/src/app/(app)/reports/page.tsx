import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { currentTerm, roster, streamsOf, streamLabel, termsOf, visibleStreamIds } from "@/lib/queries";
import { classResults } from "@/lib/results";
import { gradeFor } from "@/lib/grading";
import { gradingFor } from "@/lib/grade-scales";
import { usesMarks } from "@/lib/curriculum";
import { EmailReportCards } from "./email-form";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Report cards") };
}

export default async function Reports({ searchParams }: PageProps<"/reports">) {
  const { t } = await getT();
  const ctx = await requirePage("students.view");
  const sp = await searchParams;
  const [terms, streams, cur, visible] = await Promise.all([termsOf(ctx.school.id), streamsOf(ctx.school.id), currentTerm(ctx.school.id), visibleStreamIds(ctx)]);
  const myStreams = visible ? streams.filter((x) => visible.includes(x.id)) : streams;
  const termId = typeof sp.term === "string" ? sp.term : cur?.id;
  const streamId = typeof sp.stream === "string" ? sp.stream : myStreams[0]?.id;
  const term = terms.find((t) => t.id === termId);
  const stream = myStreams.find((x) => x.id === streamId);
  // Lower Secondary Curriculum classes: no ranking, GPA or A to F grade; learners listed by name with their competency report card.
  const marks = usesMarks(stream?.curriculum);
  const { scale } = gradingFor(ctx.school.settings.grading, stream?.levelId);
  const results = marks && term && stream ? await classResults(ctx.school.id, stream.id, [term.id], term.yearId, scale) : [];
  const subjects = [...new Set(results.flatMap((r) => r.scores.map((x) => x.code)))];
  const ordered = [...results].sort((a, b) => (a.position ?? 999) - (b.position ?? 999));

  let lscRows: { id: string; name: string; no: string; subjects: number; scores: number }[] = [];
  let published = 0;
  if (!marks && term && stream) {
    const [learners, sheets] = await Promise.all([
      roster(stream.id, term.yearId),
      db.select({ id: s.lscSheets.id }).from(s.lscSheets).where(and(eq(s.lscSheets.termId, term.id), eq(s.lscSheets.streamId, stream.id), eq(s.lscSheets.status, "published"))),
    ]);
    published = sheets.length;
    const counts = sheets.length && learners.length
      ? await db.select({ studentId: s.competencyScores.studentId, n: sql<number>`count(*)::int`, subjects: sql<number>`count(distinct ${s.competencyScores.sheetId})::int` })
        .from(s.competencyScores).where(and(inArray(s.competencyScores.sheetId, sheets.map((x) => x.id)), inArray(s.competencyScores.studentId, learners.map((l) => l.id))))
        .groupBy(s.competencyScores.studentId)
      : [];
    const by = new Map(counts.map((c) => [c.studentId, c]));
    lscRows = learners.map((l) => ({ id: l.id, name: `${l.lastName}, ${l.firstName}`, no: l.studentNo, subjects: by.get(l.id)?.subjects ?? 0, scores: by.get(l.id)?.n ?? 0 }));
  }

  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Results and report cards")}</h1><p className="muted">{t("Published results only.")}{" "}{marks ? t("Class position uses the subject-weighted average.") : t("This class follows the Lower Secondary Curriculum: report cards show each topic's competency score from 0 to 3, learners are not ranked and there is no GPA or A to F grade.")}</p></div>
      <form className="card flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="r-term">{t("Term")}</label><select id="r-term" name="term" defaultValue={termId} className="input w-auto">{terms.map((t) => <option key={t.id} value={t.id}>{t.name} {t.year}</option>)}</select></div>
        <div><label className="label" htmlFor="r-stream">{t("Class")}</label><select id="r-stream" name="stream" defaultValue={streamId} className="input w-auto">{myStreams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}</select></div>
        <button className="btn-secondary">{t("Show")}</button>
      </form>
      {term && stream && (
        <div className="card flex flex-wrap items-center gap-3 print:hidden">
          <a className="btn" href={`/api/reports/pdf?term=${term.id}&stream=${stream.id}`}>{t("Download all report cards (PDF)")}</a>
          {ctx.perms.has("grades.publish") && <EmailReportCards term={term.id} stream={stream.id} />}
        </div>
      )}
      {marks ? (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>{t("Pos.")}</th><th>{t("Student")}</th>{subjects.map((c) => <th key={c}>{c}</th>)}<th>{t("Average")}</th><th>GPA</th><th /></tr></thead>
            <tbody>
              {ordered.map((r) => (
                <tr key={r.student.id}>
                  <td className="font-medium">{r.position ?? "–"}</td>
                  <td>{r.name}</td>
                  {subjects.map((c) => { const sc = r.scores.find((x) => x.code === c); return <td key={c} className="tabular-nums">{sc?.total ?? "–"}</td>; })}
                  <td className="font-medium">{r.average ?? "–"} {r.average != null && <span className="text-xs text-stone-500">({gradeFor(r.average, scale)?.grade})</span>}</td>
                  <td>{r.gpa ?? "–"}</td>
                  <td className="whitespace-nowrap"><Link className="text-sm text-brand-700 underline" href={`/reports/${r.student.id}?term=${termId}`}>{t("Report card")}</Link> · <Link className="text-sm text-brand-700 underline" href={`/reports/${r.student.id}/transcript`}>{t("Transcript")}</Link></td>
                </tr>
              ))}
              {!results.length && <tr><td colSpan={subjects.length + 5} className="py-8 text-center text-stone-500">{t("No results.")}</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <p className="border-b border-stone-200 px-4 py-2 text-sm text-stone-600">{published} subject{published === 1 ? "" : "s"}{" "}{t("published for this class and term.")}</p>
          <table className="table">
            <thead><tr><th>{t("Student")}</th><th>{t("Student no.")}</th><th>{t("Subjects scored")}</th><th>{t("Topic scores")}</th><th /></tr></thead>
            <tbody>
              {lscRows.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td><td className="font-mono text-xs">{r.no}</td><td className="tabular-nums">{r.subjects}</td><td className="tabular-nums">{r.scores}</td>
                  <td className="whitespace-nowrap"><Link className="text-sm text-brand-700 underline" href={`/reports/${r.id}?term=${termId}`}>{t("Report card")}</Link> · <Link className="text-sm text-brand-700 underline" href={`/reports/${r.id}/transcript`}>{t("Transcript")}</Link></td>
                </tr>
              ))}
              {!lscRows.length && <tr><td colSpan={5} className="py-8 text-center text-stone-500">{t("No learners.")}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
