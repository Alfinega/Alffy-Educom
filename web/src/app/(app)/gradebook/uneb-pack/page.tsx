import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { activeYear, streamLabel, streamsOf, todayUG } from "@/lib/queries";
import { gradableScope } from "@/lib/scope";
import { openSubmission, unebPack, upperStreams } from "@/lib/uneb";
import { completeness, unebSettings, upcomingDeadlines } from "@/lib/uneb-pack";
import { ActionForm, Submit } from "@/components/action-form";
import { markSubmitted, saveUnebSettings, unlockSubmission } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("UNEB pack") };
}

const f1 = (n: number | null | undefined) => (n == null ? "–" : n.toFixed(1));

/** Continuous assessment for UNEB, S3 and S4 on the Lower Secondary Curriculum (C-EDU-025, gap items 15 to 18). */
export default async function UnebPack({ searchParams }: PageProps<"/gradebook/uneb-pack">) {
  const { t } = await getT();
  const ctx = await requirePage("grades.publish");
  const sp = await searchParams;
  const admin = (await gradableScope(ctx)) === null && !ctx.readOnly;
  const cfg = unebSettings(ctx.school.settings.uneb);
  const [years, streams, active] = await Promise.all([
    db.select().from(s.academicYears).where(eq(s.academicYears.schoolId, ctx.school.id)).orderBy(asc(s.academicYears.startsOn)),
    streamsOf(ctx.school.id).then((all) => upperStreams(ctx.school.id, all)),
    activeYear(ctx.school.id),
  ]);
  const yearId = typeof sp.year === "string" ? sp.year : active?.id ?? years.at(-1)?.id ?? "";
  const streamId = typeof sp.stream === "string" ? sp.stream : streams.find((x) => x.examYear)?.id ?? streams[0]?.id ?? "";
  const year = years.find((y) => y.id === yearId);
  const stream = streams.find((x) => x.id === streamId);
  const pack = year && stream ? await unebPack(ctx.school.id, stream, year.id, ctx.school.settings.uneb) : null;
  const lock = year && stream ? await openSubmission(stream.id, year.id) : null;
  const check = pack ? completeness(pack.rows) : null;
  const deadlines = upcomingDeadlines(cfg.deadlines, todayUG());
  const subjectName = new Map((pack?.subjects ?? []).map((x) => [x.id, x]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("UNEB pack")}</h1>
        <p className="muted">{t("Continuous assessment for UNEB from S3 and S4 classes on the Lower Secondary Curriculum: each candidate's average topic (AOI) score per subject in the terms UNEB counts, and their UNEB project score. UNEB won't grade a candidate with missing scores, so check the list below before the deadline.")}{" "}<Link className="text-brand-700 underline" href="/gradebook">{t("Competency scores")}</Link> · <Link className="text-brand-700 underline" href="/gradebook/projects">{t("Project work")}</Link> · <Link className="text-brand-700 underline" href="/gradebook/uneb">{t("UNEB results")}</Link></p>
      </div>

      {deadlines.length > 0 && (
        <div className="card space-y-1 text-sm" role="status">
          {deadlines.map((d) => <p key={d.label + d.date}><b>{d.label}</b>: {d.date} ({d.daysLeft === 0 ? t("today") : d.daysLeft === 1 ? t("1 day left") : fill(t("%s days left"), d.daysLeft)})</p>)}
        </div>
      )}

      <form className="card flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="p-year">{t("Year")}</label>
          <select id="p-year" name="year" defaultValue={yearId} className="input w-auto">{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></div>
        <div><label className="label" htmlFor="p-stream">{t("Class")}</label>
          <select id="p-stream" name="stream" defaultValue={streamId} className="input w-auto">{streams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}</select></div>
        <button className="btn-secondary">{t("Show")}</button>
      </form>
      {!streams.length && <div className="card muted">{t("No S3 or S4 class follows the Lower Secondary Curriculum yet.")}</div>}

      {pack && check && year && stream && (
        <section className="card space-y-3 overflow-x-auto" aria-label={t("Completeness check")}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">{streamLabel(stream)} · {year.name}{" "}{t("· counts term")}{" "}{pack.terms.join(" and ")}</h2>
            <a className="btn-secondary" href={`/api/uneb/pack?year=${year.id}&stream=${stream.id}`}>{t("Download Excel (.xlsx)")}</a>
          </div>
          <p className="text-sm"><b>{check.complete} of {check.total}</b>{" "}{t("candidates complete.")}{lock && <>{" "}{t("Marked as sent to UNEB on")}{" "}{lock.submittedAt.toISOString().slice(0, 10)}{t(": term")}{" "}{lock.terms.join(" and ")}{" "}{t("scores and UNEB projects are locked.")}</>}</p>
          {check.incomplete.length > 0 && (
            <ul className="space-y-1 text-sm">
              {check.incomplete.map((r) => <li key={r.candidate.id}><b>{r.candidate.name}</b>: {r.problems.join("; ")}</li>)}
            </ul>
          )}
          <table className="table text-xs">
            <thead><tr><th>{t("Candidate")}</th><th>{t("Index no.")}</th>{pack.subjects.map((x) => <th key={x.id} title={x.name} className="text-center">{x.unebCode ?? x.code}</th>)}<th>{t("Project")}</th></tr></thead>
            <tbody>
              {pack.rows.map((r) => (
                <tr key={r.candidate.id}>
                  <td>{r.candidate.name}</td><td className="font-mono">{r.candidate.indexNo ?? "–"}</td>
                  {pack.subjects.map((x) => { const c = r.cells.find((y) => y.subjectId === x.id); return (
                    <td key={x.id} className={`text-center tabular-nums ${c?.missingTerms.length ? "text-amber-700" : ""}`} title={c ? `${subjectName.get(x.id)?.name}: ${pack.terms.map((tv) => `term ${tv} ${f1(c.byTerm[tv])}`).join(", ")}` : undefined}>
                      {c ? f1(c.aoi) : <span className="text-stone-300">·</span>}
                    </td>
                  ); })}
                  <td className="tabular-nums">{r.project ? f1(r.project.score) : "–"}</td>
                </tr>
              ))}
              {!pack.rows.length && <tr><td colSpan={pack.subjects.length + 3} className="py-6 text-center text-stone-500">{t("No learners in this class that year.")}</td></tr>}
            </tbody>
          </table>
          <p className="text-xs text-stone-500">{t("Each number is the candidate's average topic score (0 to 3) in the counted terms, from published sheets only; amber means a counted term is missing. UNEB's own upload format isn't public, so the Excel file is EDUCOM's layout for typing or pasting into UNEB's software.")}</p>
          {admin && (lock ? (
            <ActionForm action={unlockSubmission} className="flex flex-wrap items-end gap-2 border-t border-stone-200 pt-3">
              <input type="hidden" name="id" value={lock.id} />
              <div className="grow"><label className="label" htmlFor="p-reason">{t("Reason to unlock")}</label><input id="p-reason" name="reason" className="input" minLength={10} required /></div>
              <Submit className="btn-secondary">{t("Unlock for correction")}</Submit>
            </ActionForm>
          ) : (
            <ActionForm action={markSubmitted} className="border-t border-stone-200 pt-3">
              <input type="hidden" name="yearId" value={year.id} /><input type="hidden" name="streamId" value={stream.id} />
              <p className="mb-2 text-xs text-stone-500">{t("Once the scores are in UNEB's system, mark the class as sent. Teachers then can't change term")}{" "}{pack.terms.join(" and ")}{" "}{t("scores or UNEB projects for this class until an admin unlocks it with a reason.")}</p>
              <Submit>{t("Mark as sent to UNEB")}</Submit>
            </ActionForm>
          ))}
        </section>
      )}

      {admin && (
        <ActionForm action={saveUnebSettings} className="card space-y-3">
          <h2 className="font-semibold">{t("Terms and deadlines")}</h2>
          <p className="text-xs text-stone-500">{t("UNEB's rules change each year: its March 2026 circular asked for S4 scores from terms 1 and 2. Set them from the latest circular.")}</p>
          <div className="flex flex-wrap gap-6 text-sm">
            {(["s3", "s4"] as const).map((lv) => (
              <fieldset key={lv}><legend className="label">{fill(t("%s counts"), lv.toUpperCase())}</legend>
                {[1, 2, 3].map((tv) => <label key={tv} className="mr-3"><input type="checkbox" name={`${lv}_${tv}`} defaultChecked={(lv === "s3" ? cfg.termsS3 : cfg.termsS4).includes(tv)} />{" "}{t("Term")}{" "}{tv}</label>)}
              </fieldset>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex gap-2">
                <input name={`dl_${i}`} aria-label={fill(t("Deadline %s name"), i + 1)} placeholder={t("e.g. S3 and S4 scores")} defaultValue={cfg.deadlines[i]?.label ?? ""} className="input" />
                <input type="date" name={`dd_${i}`} aria-label={fill(t("Deadline %s date"), i + 1)} defaultValue={cfg.deadlines[i]?.date ?? ""} className="input w-auto" />
              </div>
            ))}
          </div>
          <p className="text-xs text-stone-500">{t("Admins get a reminder two weeks, one week and one day before each deadline.")}</p>
          <Submit>{t("Save terms and deadlines")}</Submit>
        </ActionForm>
      )}
    </div>
  );
}
