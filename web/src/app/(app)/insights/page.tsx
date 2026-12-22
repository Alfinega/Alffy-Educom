import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { gradableScope } from "@/lib/scope";
import { streamLabel, streamsOf } from "@/lib/queries";
import { classPredictions, teacherInsights, type PredictionRow } from "@/lib/insights";

export const metadata: Metadata = { title: "Teaching insights" };
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const num = (v: number | null, suffix = "") => (v == null ? "–" : `${v}${suffix}`);
const RISK = { at_risk: "Below the pass mark", borderline: "Close to the pass mark", ok: "On track" } as const;
const TREND = { up: "Rising", down: "Falling", steady: "Steady" } as const;

export default async function Insights({ searchParams }: PageProps<"/insights">) {
  const ctx = await requirePage("grades.enter");
  const sp = await searchParams;
  const scope = await gradableScope(ctx);
  const streams = await streamsOf(ctx.school.id);
  const label = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const subjects = await db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id));
  const subjectName = new Map(subjects.map((x) => [x.id, x.name]));

  // Teachers see the classes and subjects they teach; admins and heads choose a class.
  const chosen = streams.find((x) => x.id === one(sp.class))?.id;
  let pairs: { streamId: string; subjectId: string }[] | undefined;
  if (!scope || scope.departments.length) {
    if (chosen) {
      const taught = await db.selectDistinct({ subjectId: s.teachingAssignments.subjectId }).from(s.teachingAssignments).where(eq(s.teachingAssignments.streamId, chosen));
      pairs = taught.map((t) => ({ streamId: chosen, subjectId: t.subjectId }));
    } else pairs = scope ? scope.pairs : [];
  }
  const lines = await teacherInsights(ctx, pairs);
  const watchStreams = chosen ? [chosen] : [...new Set(lines.map((l) => l.streamId))];
  const watch: PredictionRow[] = [];
  for (const id of watchStreams.slice(0, 10)) {
    const mine = lines.filter((l) => l.streamId === id).map((l) => l.subjectId);
    const rows = await classPredictions(ctx, id, undefined);
    watch.push(...rows.filter((r) => (chosen || mine.includes(r.subjectId)) && r.risk !== "ok"));
  }
  const streamOf = new Map<string, string>();
  if (watch.length) {
    const en = await db.select({ studentId: s.enrolments.studentId, streamId: s.enrolments.streamId }).from(s.enrolments).where(and(inArray(s.enrolments.studentId, watch.map((w) => w.studentId)), inArray(s.enrolments.streamId, watchStreams)));
    for (const e of en) streamOf.set(e.studentId, e.streamId);
  }
  const { passMark } = ctx.school.settings.grading;

  return (
    <div className="space-y-6">
      <div><h1 className="h1">Teaching insights</h1>
        <p className="muted">How each of your classes is doing this term, what is waiting to be marked, and which learners may fall below the pass mark of {passMark} next term. Predictions come from each learner&apos;s published results in earlier terms, so they are a guide, not a verdict.</p></div>

      {(!scope || scope.departments.length > 0) && (
        <form method="get" className="card flex flex-wrap items-end gap-3">
          <div><label className="label" htmlFor="class">Class</label>
            <select id="class" name="class" className="input" defaultValue={chosen ?? ""}><option value="">{scope ? "Classes I teach" : "Choose a class"}</option>{streams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}</select></div>
          <button className="btn-secondary" type="submit">Show</button>
        </form>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Class · subject</th><th>Average this term</th><th>Last term</th><th>Change</th><th>Marks in</th><th>Below pass next term</th><th>Hand-in, last 30 days</th><th>To mark</th></tr></thead>
          <tbody>{lines.map((l) => (
            <tr key={`${l.streamId}|${l.subjectId}`}>
              <td className="text-sm">{label.get(l.streamId) ?? "?"} · {subjectName.get(l.subjectId) ?? "?"}</td>
              <td>{num(l.average)}</td><td>{num(l.previousAverage)}</td>
              <td className={l.change != null && l.change < 0 ? "text-red-700" : l.change != null && l.change > 0 ? "text-green-700" : ""}>{l.change == null ? "–" : `${l.change > 0 ? "+" : ""}${l.change}`}</td>
              <td className="text-xs">{l.marksEntered} of {l.learners}{l.marksEntered > l.marksPublished ? ` (${l.marksEntered - l.marksPublished} not published)` : ""}</td>
              <td>{l.atRisk}{l.borderline ? <span className="muted text-xs"> + {l.borderline} close</span> : null}</td>
              <td>{num(l.handInRate, "%")}</td>
              <td className="text-xs">{l.toMark + l.examAnswersToMark ? <>{l.toMark ? <Link className="underline" href="/assignments">{l.toMark} assignment{l.toMark === 1 ? "" : "s"}</Link> : null}{l.toMark && l.examAnswersToMark ? ", " : ""}{l.examAnswersToMark ? <Link className="underline" href="/exams">{l.examAnswersToMark} exam answer{l.examAnswersToMark === 1 ? "" : "s"}</Link> : null}</> : "Nothing"}</td>
            </tr>
          ))}{!lines.length && <tr><td colSpan={8} className="muted text-center">{scope && !scope.departments.length ? "You have no classes assigned to teach." : "Choose a class to see its subjects."}</td></tr>}</tbody>
        </table>
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Learners to watch</h2>
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Learner</th><th>Class</th><th>Subject</th><th>Results so far</th><th>Predicted next term</th><th>Trend</th><th></th></tr></thead>
            <tbody>{watch.map((w) => (
              <tr key={`${w.studentId}|${w.subjectId}`}>
                <td><Link className="text-brand-700 underline" href={`/students/${w.studentId}`}>{w.name}</Link></td>
                <td className="text-xs">{label.get(streamOf.get(w.studentId) ?? "") ?? ""}</td><td>{w.subject}</td>
                <td className="text-xs">{w.history.map((h) => h.total).join(", ")}</td>
                <td><b>{w.prediction.predicted}</b>{w.prediction.confidence === "low" ? <span className="muted text-xs"> (one term only)</span> : null}</td>
                <td>{TREND[w.prediction.trend]}</td>
                <td><span className={`badge ${w.risk === "at_risk" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{RISK[w.risk]}</span></td>
              </tr>
            ))}{!watch.length && <tr><td colSpan={7} className="muted text-center">No learner is predicted to fall below or near the pass mark.</td></tr>}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
