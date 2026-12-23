import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { resultsCube } from "@/lib/chart3d";
import { termsOf } from "@/lib/queries";
import { errorMessage } from "@/lib/app-api";
import { Bars3d } from "@/components/views-3d";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Results in 3D") };
}

/** Average published marks by class and subject as a 3D chart, with the same figures in a table (C-EDU-083). */
export default async function Results3d({ searchParams }: { searchParams: Promise<{ term?: string }> }) {
  const { t } = await getT();
  const ctx = await requirePage("grades.enter", "analytics.view");
  const terms = await termsOf(ctx.school.id);
  const sp = await searchParams;
  let cube: Awaited<ReturnType<typeof resultsCube>> | null = null, problem: string | null = null;
  try { cube = await resultsCube(ctx, sp.term && /^[0-9a-f-]{36}$/.test(sp.term) ? sp.term : null); } catch (e) { problem = errorMessage(e); }
  const cell = (c: string, s: string) => cube?.cells.find((x) => x.classId === c && x.subjectId === s);
  return (
    <div className="space-y-4">
      <div><Link href="/insights" className="text-sm text-stone-500">{t("← Teaching insights")}</Link><h1 className="h1">{t("Results in 3D")}</h1>
        <p className="muted">{t("Average published mark out of 100 for each class and subject you can see. Red is under 40, amber under 60, green 60 and over.")}</p></div>
      <form className="flex flex-wrap items-end gap-2" method="get">
        <div><label className="label" htmlFor="term">{t("Term")}</label><select id="term" name="term" defaultValue={cube?.termId ?? sp.term} className="input">{terms.map((t) => <option key={t.id} value={t.id}>{t.name} {t.year}</option>)}</select></div>
        <button className="btn-secondary" type="submit">{t("Show")}</button>
      </form>
      {problem && <p>{problem}</p>}
      {cube && !cube.cells.length && <p className="muted text-sm">{t("No published marks for this term yet.")}</p>}
      {cube && cube.cells.length > 0 && (
        <>
          <Bars3d classes={cube.classes} subjects={cube.subjects} cells={cube.cells} />
          <div className="card overflow-x-auto p-0"><table className="table text-sm" data-testid="cube-table"><thead><tr><th>{t("Class")}</th>{cube.subjects.map((s) => <th key={s.id} className="text-right">{s.name}</th>)}</tr></thead>
            <tbody>{cube.classes.map((c) => <tr key={c.id}><td>{c.name}</td>{cube!.subjects.map((s) => { const x = cell(c.id, s.id); return <td key={s.id} className="text-right tabular-nums">{x ? x.average : "—"}</td>; })}</tr>)}</tbody></table></div>
        </>
      )}
    </div>
  );
}
