import type { Metadata } from "next";
import { lscLabel } from "@/lib/i18n-format";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { UNEB_GRADES, UNEB_RESULTS, unebWarnings } from "@/lib/lsc-report";
import { activeYear, streamLabel, streamsOf } from "@/lib/queries";
import { gradableScope } from "@/lib/scope";
import { examYearStreams, unebClass } from "@/lib/uneb";
import { ActionForm, Submit } from "@/components/action-form";
import { saveUnebResults } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("UNEB results") };
}

const Grade = ({ name, value, label }: { name: string; value: string; label: string }) => (
  <select name={name} defaultValue={value} aria-label={label} className="input w-14 px-1 py-1 text-center text-sm">
    <option value="">–</option>
    {UNEB_GRADES.map((g) => <option key={g.grade} value={g.grade}>{g.grade}</option>)}
  </select>
);

/** UNEB's UCE results for S4 classes on the Lower Secondary Curriculum, typed from UNEB's release (C-EDU-024, gap item 14). */
export default async function UnebResults({ searchParams }: PageProps<"/gradebook/uneb">) {
  const { t } = await getT();
  const ctx = await requirePage("grades.publish");
  const sp = await searchParams;
  const schoolWide = (await gradableScope(ctx)) === null;
  const [years, streams, active] = await Promise.all([
    db.select().from(s.academicYears).where(eq(s.academicYears.schoolId, ctx.school.id)).orderBy(asc(s.academicYears.startsOn)),
    streamsOf(ctx.school.id).then((all) => examYearStreams(ctx.school.id, all)),
    activeYear(ctx.school.id),
  ]);
  const yearId = typeof sp.year === "string" ? sp.year : active?.id ?? years.at(-1)?.id ?? "";
  const streamId = typeof sp.stream === "string" ? sp.stream : streams[0]?.id ?? "";
  const year = years.find((y) => y.id === yearId);
  const stream = streams.find((x) => x.id === streamId);
  const data = year && stream ? await unebClass(ctx.school.id, stream.id, year.id) : null;
  const canEdit = schoolWide && !ctx.readOnly;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("UNEB results")}</h1>
        <p className="muted">{t("Type each S4 candidate's UCE results from UNEB's release: the grade A to E for each subject they sat, the project grade and the result. EDUCOM doesn't work these out, because UNEB doesn't publish its cut-offs. They show on the learner's transcript.")}{" "}<Link className="text-brand-700 underline" href="/gradebook">{t("Competency scores")}</Link></p>
      </div>
      <form className="card flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="u-year">{t("Year sat")}</label>
          <select id="u-year" name="year" defaultValue={yearId} className="input w-auto">{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></div>
        <div><label className="label" htmlFor="u-stream">{t("S4 class")}</label>
          <select id="u-stream" name="stream" defaultValue={streamId} className="input w-auto">{streams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}</select></div>
        <button className="btn-secondary">{t("Show")}</button>
      </form>
      {!streams.length && <div className="card muted">{t("No S4 class follows the Lower Secondary Curriculum yet.")}</div>}
      {!schoolWide && <div className="card text-sm text-stone-600">{t("Only a school admin can record UNEB results. You can view them here.")}</div>}
      {data && year && stream && (
        <ActionForm action={saveUnebResults} className="card space-y-3 overflow-x-auto">
          <input type="hidden" name="yearId" value={year.id} />
          <input type="hidden" name="streamId" value={stream.id} />
          <h2 className="font-semibold">{streamLabel(stream)}{" "}{t("· UCE")}{" "}{year.name}</h2>
          <fieldset disabled={!canEdit} className="contents">
            <table className="table text-sm">
              <thead><tr><th>{t("Candidate")}</th><th>{t("Index no.")}</th>{data.columns.map((c) => <th key={c.id} title={c.name} className="text-center">{c.code || c.name}</th>)}<th className="text-center">{t("Project")}</th><th>{t("Result")}</th></tr></thead>
              <tbody>
                {data.candidates.map((c) => {
                  const r = data.existing.get(c.id);
                  const grade = new Map((r?.grades ?? []).map((g) => [g.subjectId, g.grade]));
                  const warn = r ? unebWarnings({ result: r.result as 1 | 2 | 3 | null, projectGrade: r.projectGrade, grades: r.grades }, c.takes.size) : [];
                  return (
                    <tr key={c.id}>
                      <td>{c.name}{warn.length > 0 && <ul className="mt-1 space-y-0.5 text-xs text-amber-700">{warn.map((w) => <li key={w}>{w}</li>)}</ul>}</td>
                      <td className="font-mono text-xs">{c.indexNo ?? <span className="text-amber-700">missing</span>}</td>
                      {data.columns.map((col) => (
                        <td key={col.id} className="text-center">
                          {c.takes.has(col.id) ? <Grade name={`g:${c.id}:${col.id}`} value={grade.get(col.id) ?? ""} label={`${c.name}, ${col.name}`} /> : <span className="text-stone-300">·</span>}
                        </td>
                      ))}
                      <td className="text-center"><Grade name={`p:${c.id}`} value={r?.projectGrade ?? ""} label={`${c.name}, project`} /></td>
                      <td>
                        <select name={`r:${c.id}`} defaultValue={r?.result ? String(r.result) : ""} aria-label={`${c.name}, result`} className="input w-auto py-1 text-sm">
                          <option value="">–</option>
                          <option value="1">{t("Result 1")}</option><option value="2">{t("Result 2")}</option><option value="3">{t("Result 3")}</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
                {!data.candidates.length && <tr><td colSpan={data.columns.length + 4} className="py-6 text-center text-stone-500">{t("No learners in this class that year.")}</td></tr>}
              </tbody>
            </table>
          </fieldset>
          <div className="text-xs text-stone-500 space-y-0.5">
            <p>{t("Grades:")}{" "}{UNEB_GRADES.map((g) => `${g.grade} ${lscLabel(t, g.label)}`).join(", ")}{t(". A dot means the learner doesn't sit that subject (S3 and S4 electives come from their registration).")}</p>
            {Object.values(UNEB_RESULTS).map((t) => <p key={t}>{t}.</p>)}
          </div>
          {canEdit && data.candidates.length > 0 && <Submit>{t("Save UNEB results")}</Submit>}
        </ActionForm>
      )}
    </div>
  );
}
