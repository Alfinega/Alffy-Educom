import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { currentTerm, streamsOf, streamLabel, termsOf, visibleStreamIds } from "@/lib/queries";
import { classResults } from "@/lib/results";
import { gradeFor } from "@/lib/grading";
import { usesMarks } from "@/lib/curriculum";

export const metadata: Metadata = { title: "Report cards" };

export default async function Reports({ searchParams }: PageProps<"/reports">) {
  const ctx = await requirePage("students.view");
  const sp = await searchParams;
  const [terms, streams, cur, visible] = await Promise.all([termsOf(ctx.school.id), streamsOf(ctx.school.id), currentTerm(ctx.school.id), visibleStreamIds(ctx)]);
  const myStreams = visible ? streams.filter((x) => visible.includes(x.id)) : streams;
  const termId = typeof sp.term === "string" ? sp.term : cur?.id;
  const streamId = typeof sp.stream === "string" ? sp.stream : myStreams[0]?.id;
  const term = terms.find((t) => t.id === termId);
  const stream = myStreams.find((x) => x.id === streamId);
  const results = term && stream ? await classResults(ctx.school.id, stream.id, [term.id], term.yearId, ctx.school.settings.grading.scale) : [];
  const subjects = [...new Set(results.flatMap((r) => r.scores.map((x) => x.code)))];
  // Lower Secondary Curriculum classes: no ranking, GPA or A to F grade; learners listed by name.
  const marks = usesMarks(stream?.curriculum);
  const ordered = marks ? [...results].sort((a, b) => (a.position ?? 999) - (b.position ?? 999)) : results;

  return (
    <div className="space-y-6">
      <div><h1 className="h1">Results and report cards</h1><p className="muted">Published results only. {marks ? "Class position uses the subject-weighted average." : "This class follows the Lower Secondary Curriculum: learners are not ranked and there is no GPA or A to F grade."}</p></div>
      <form className="card flex flex-wrap items-end gap-3">
        <div><label className="label">Term</label><select name="term" defaultValue={termId} className="input w-auto">{terms.map((t) => <option key={t.id} value={t.id}>{t.name} {t.year}</option>)}</select></div>
        <div><label className="label">Class</label><select name="stream" defaultValue={streamId} className="input w-auto">{myStreams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}</select></div>
        <button className="btn-secondary">Show</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr>{marks && <th>Pos.</th>}<th>Student</th>{subjects.map((c) => <th key={c}>{c}</th>)}<th>Average</th>{marks && <th>GPA</th>}<th /></tr></thead>
          <tbody>
            {ordered.map((r) => (
              <tr key={r.student.id}>
                {marks && <td className="font-medium">{r.position ?? "–"}</td>}
                <td>{r.name}</td>
                {subjects.map((c) => { const sc = r.scores.find((x) => x.code === c); return <td key={c} className="tabular-nums">{sc?.total ?? "–"}</td>; })}
                <td className="font-medium">{r.average ?? "–"} {marks && r.average != null && <span className="text-xs text-stone-500">({gradeFor(r.average, ctx.school.settings.grading.scale)?.grade})</span>}</td>
                {marks && <td>{r.gpa ?? "–"}</td>}
                <td><Link className="text-sm text-brand-700 underline" href={`/reports/${r.student.id}?term=${termId}`}>Report card</Link></td>
              </tr>
            ))}
            {!results.length && <tr><td colSpan={subjects.length + (marks ? 5 : 3)} className="py-8 text-center text-stone-500">No results.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
