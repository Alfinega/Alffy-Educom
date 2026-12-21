import { descriptorFor } from "@/lib/lsc-scores";
import { attendanceLine, type AttendanceTally, type SubjectBlock, type YearSummaryRow } from "@/lib/lsc-report";

const f1 = (n: number | null | undefined) => (n == null ? "–" : n.toFixed(1));

/** Body of a Lower Secondary Curriculum report card (C-EDU-024): topic scores per subject, projects, year summary, key. No position. */
export function LscCard({ blocks, projects, attendance, isLastTerm, year, courseworkWeight }: {
  blocks: SubjectBlock[];
  projects: { title: string; subject: string | null; score: number | null; forUneb: boolean }[];
  attendance: AttendanceTally; isLastTerm: boolean; year: YearSummaryRow[]; courseworkWeight: number;
}) {
  const att = attendanceLine(attendance);
  return (
    <div className="space-y-5">
      {att && <p className="text-sm"><span className="label">Attendance</span> {att}</p>}
      {blocks.map((b) => (
        <section key={b.subjectId} className="space-y-1 break-inside-avoid" aria-label={b.name}>
          <h3 className="flex items-baseline justify-between text-sm font-semibold">
            <span>{b.name}{b.code ? <span className="ml-1 font-mono text-xs font-normal text-stone-400">{b.code}</span> : null}</span>
            <span className="text-xs font-normal text-stone-500">{b.average != null ? `Term average ${f1(b.average)} · ${b.descriptor?.label}` : "Not scored this term"}</span>
          </h3>
          <table className="table text-xs">
            <thead><tr><th className="w-1/4">Topic</th><th>Competency</th><th>Score</th><th>Descriptor</th></tr></thead>
            <tbody>
              {b.topics.map((t) => (
                <tr key={t.title}><td>{t.title}</td><td className="text-stone-600">{t.competency}</td><td className="tabular-nums">{f1(t.score)}</td><td>{t.descriptor?.label ?? "–"}</td></tr>
              ))}
            </tbody>
          </table>
          <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
            <dt className="font-medium text-stone-500">Generic skills</dt><dd>{b.genericSkills ?? "–"}</dd>
            <dt className="font-medium text-stone-500">Remarks</dt><dd>{b.remark ?? "–"}</dd>
            <dt className="font-medium text-stone-500">Teacher</dt><dd>{b.initials || "–"}</dd>
          </dl>
        </section>
      ))}
      {!blocks.length && <p className="py-6 text-center text-sm text-stone-500">No published competency scores for this term yet.</p>}

      <section className="space-y-1 break-inside-avoid">
        <h3 className="text-sm font-semibold">Projects</h3>
        {projects.length ? (
          <table className="table text-xs">
            <thead><tr><th>Project</th><th>Subject</th><th>Score</th><th>Descriptor</th></tr></thead>
            <tbody>{projects.map((p) => (
              <tr key={p.title}><td>{p.title}{p.forUneb && <span className="ml-1 text-stone-500">(sent to UNEB)</span>}</td><td>{p.subject ?? "–"}</td><td className="tabular-nums">{f1(p.score)}</td>
                <td>{descriptorFor(p.score)?.label ?? "–"}</td></tr>
            ))}</tbody>
          </table>
        ) : <p className="text-xs text-stone-500">No project recorded this term.</p>}
      </section>

      {isLastTerm && (
        <section className="space-y-1 break-inside-avoid">
          <h3 className="text-sm font-semibold">End of year summary</h3>
          {year.length ? (
            <table className="table text-xs">
              <thead><tr><th>Subject</th><th>Coursework ({courseworkWeight}%)</th><th>End of year ({100 - courseworkWeight}%)</th><th>Level out of 3</th><th>Descriptor</th></tr></thead>
              <tbody>{year.map((r) => (
                <tr key={r.subjectId}><td>{r.name}</td><td className="tabular-nums">{f1(r.coursework)}</td><td className="tabular-nums">{f1(r.endOfYear)}</td>
                  <td className="tabular-nums font-medium">{f1(r.level)}{!r.complete && r.level != null && <span className="font-normal text-stone-500"> (incomplete)</span>}</td><td>{r.descriptor?.label ?? "–"}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="text-xs text-stone-500">No published scores for this year yet.</p>}
        </section>
      )}

      <section className="rounded-lg bg-stone-50 p-3 text-xs text-stone-600 break-inside-avoid">
        <h3 className="mb-1 font-semibold text-stone-700">Key</h3>
        <p>Each topic is scored from 0 to 3, to one decimal, against its learning outcomes:</p>
        <ul className="mt-1 space-y-0.5">
          <li><b>Outstanding</b> (2.5 to 3.0): most or all learning outcomes achieved.</li>
          <li><b>Moderate</b> (1.5 to 2.4): many learning outcomes achieved, enough for overall achievement.</li>
          <li><b>Basic</b> (below 1.5): few learning outcomes achieved, not enough for overall achievement.</li>
        </ul>
        <p className="mt-1">Lower Secondary Curriculum: learners are assessed against learning outcomes, not against each other, so this report has no class position, GPA or grade.</p>
      </section>
    </div>
  );
}
