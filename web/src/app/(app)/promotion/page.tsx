import type { Metadata } from "next";
import { and, count, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { streamsOf, streamLabel } from "@/lib/queries";
import { proposePromotion } from "@/lib/promotion";
import { lscRule } from "@/lib/lsc-promotion";
import Link from "next/link";
import { ActionForm, Submit } from "@/components/action-form";
import { applyPromotion } from "./actions";

export const metadata: Metadata = { title: "Promotion" };

const TONE = { promote: "bg-brand-100 text-brand-700", graduate: "bg-sky-100 text-sky-700", repeat: "bg-amber-100 text-amber-800", no_results: "" };

export default async function Promotion({ searchParams }: PageProps<"/promotion">) {
  const ctx = await requirePage("promotion.run");
  const sp = await searchParams;
  const streams = await streamsOf(ctx.school.id);
  const streamId = typeof sp.stream === "string" ? sp.stream : "";
  const p = streamId ? await proposePromotion(ctx.school.id, streamId, ctx.school.settings) : null;
  const done = p?.nextYear
    ? new Set((await db.select({ id: s.enrolments.studentId }).from(s.enrolments).where(and(eq(s.enrolments.yearId, p.nextYear.id), eq(s.enrolments.schoolId, ctx.school.id)))).map((r) => r.id))
    : new Set<string>();
  const rules = ctx.school.settings.promotion;
  const lsc = lscRule(rules.lsc);
  const [{ n: pendingResits }] = await db.select({ n: count() }).from(s.resits).where(and(eq(s.resits.schoolId, ctx.school.id), eq(s.resits.status, "pending")));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Promotion</h1>
        <p className="muted">
          Rules: average ≥ {rules.minAverage}, at most {rules.maxFailedSubjects} failed subjects{rules.coreMustPass ? ", all core subjects passed" : ""}. Distinction at {rules.distinctionAverage}.{rules.carryOverMax ? ` Up to ${rules.carryOverMax} more failed subjects can be carried into next year.` : ""}
          Uses published results across every term of the active year. Change the rules in Settings.
        </p>
        <p className="muted mt-1">
          New-curriculum classes (S1 to S4 on the Lower Secondary Curriculum): {lsc.rule === "all"
            ? "every learner with published scores moves up; you can hold any learner back."
            : `average year level ≥ ${lsc.minLevel}, at most ${lsc.maxBasicSubjects} subjects at Basic${lsc.requireProject ? ", and a scored project this year" : ""}.`}
          {" "}Learners are not ranked, so there are no distinctions.
        </p>
        <p className="mt-2 text-sm"><Link href="/promotion/resits" className="link">Carried subjects to resit</Link>{pendingResits ? <span className="badge ml-2 bg-amber-100 text-amber-800">{pendingResits} pending</span> : null}</p>
      </div>
      <form className="card flex items-end gap-3">
        <div><label className="label">Class</label>
          <select name="stream" defaultValue={streamId} className="input w-auto">
            <option value="">Choose…</option>
            {streams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}
          </select></div>
        <button className="btn-secondary">Preview</button>
      </form>
      {p && (
        <ActionForm action={applyPromotion} className="card p-0">
          <input type="hidden" name="streamId" value={p.stream.id} />
          <div className="px-4 pt-4 text-sm">
            {streamLabel(p.stream)} {p.year.name} → {p.nextYear ? <>{p.target ? streamLabel(p.target) : "graduation"} {p.nextYear.name}</> : <span className="text-red-600">no next academic year yet</span>}
            {p.lsc && <span className="badge ml-2 bg-brand-100 text-brand-700">New curriculum</span>}
            {p.lsc && p.target && p.target.curriculum !== "lsc" && <p className="muted mt-1">Entry to {p.target.level} usually depends on UCE results, so check each learner before applying.</p>}
          </div>
          <table className="table mt-3">
            <thead>{p.lsc
              ? <tr><th>Student</th><th>Year level (of 3)</th><th>Subjects at Basic</th><th>Project</th><th>Proposed</th><th>Decision</th></tr>
              : <tr><th>Student</th><th>Average</th><th>Failed</th><th>Core failed</th><th>Proposed</th><th>Decision</th></tr>}</thead>
            <tbody>
              {p.decisions.map((d) => (
                <tr key={d.studentId}>
                  <td className="font-medium">{d.name}{d.distinction && <span className="badge ml-2 bg-yellow-100 text-yellow-800">Distinction</span>}</td>
                  <td className="tabular-nums">{d.average ?? "–"}</td>
                  <td>{d.model === "lsc" ? <span title={d.basic?.join(", ") || undefined}>{d.failed}{d.basic?.length ? <span className="block text-xs text-stone-500">{d.basic.join(", ")}</span> : null}</span> : d.failed}</td>
                  <td className="text-xs">{d.model === "lsc" ? (d.decision === "no_results" ? "–" : d.noProject ? <span className="text-amber-700">None scored</span> : "Scored") : d.failedCore.join(", ") || "–"}</td>
                  <td><span className={`badge ${TONE[d.decision]}`}>{d.decision.replace("_", " ")}</span>{d.carried?.length ? <div className="text-xs text-amber-700">Carries {d.carried.join(", ")}</div> : null}</td>
                  <td>
                    {done.has(d.studentId) ? <span className="text-xs text-stone-500">Applied</span> : d.decision === "no_results" ? "–" : (
                      <select name={`decision.${d.studentId}`} defaultValue={d.decision} className="input w-auto py-1 text-xs">
                        {(p.target ? ["promote", "repeat"] : ["graduate", "repeat"]).map((x) => <option key={x} value={x}>{x}</option>)}
                      </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {p.nextYear && (
            <div className="flex items-center justify-between gap-4 px-4 pb-4 pt-3">
              <p className="muted">{rules.mode === "manual" ? "Review and override any decision, then apply." : "Automatic mode: proposed decisions apply as shown."} Every decision is logged.</p>
              <Submit>Apply decisions</Submit>
            </div>
          )}
        </ActionForm>
      )}
    </div>
  );
}
