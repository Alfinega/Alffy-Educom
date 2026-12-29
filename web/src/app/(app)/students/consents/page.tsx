import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { CONSENT_FIELDS, CONSENT_LABEL } from "@/lib/consent-rules";
import { schoolConsents, type Need } from "@/lib/consents";
import { streamLabel, streamsOf, visibleStreamIds } from "@/lib/queries";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Consents") };
}
const PAGE = 100;
const MARK: Record<string, [string, string]> = { missing: ["?", "text-amber-700"], yes: ["✓", "text-green-700"], no: ["✕", "text-red-700"] };

/** Every learner this year and what their parents have still to answer or confirm (C-EDU-133). */
export default async function SchoolConsents({ searchParams }: { searchParams: Promise<{ need?: string; stream?: string; page?: string }> }) {
  const { t } = await getT();
  const ctx = await requirePage("students.manage", "admissions.manage");
  const sp = await searchParams;
  const need: Need | null = sp.need === "missing" || sp.need === "unconfirmed" ? sp.need : null;
  const [all, visible] = await Promise.all([streamsOf(ctx.school.id), visibleStreamIds(ctx)]);
  const streams = visible ? all.filter((x) => visible.includes(x.id)) : all;
  const stream = streams.find((x) => x.id === sp.stream)?.id ?? null;
  const page = Math.max(1, Math.trunc(Number(sp.page)) || 1);
  const x = await schoolConsents(ctx, { need, streamId: stream, limit: PAGE, offset: (page - 1) * PAGE });
  const href = (o: { need?: string | null; page?: number }) => { const q = new URLSearchParams(); const n = o.need === undefined ? need : o.need; if (n) q.set("need", n); if (stream) q.set("stream", stream); if (o.page && o.page > 1) q.set("page", String(o.page)); return `/students/consents${q.size ? `?${q}` : ""}`; };
  const tabs: [string | null, string, number][] = [[null, "All learners", x.counts.learners], ["missing", "Answers missing", x.counts.missing], ["unconfirmed", "Not yet confirmed by the parent", x.counts.unconfirmed]];
  return (
    <div className="space-y-5">
      <div><Link href="/students" className="text-sm text-stone-500">{t("← Students")}</Link><h1 className="h1">{t("Consents")}</h1>
        <p className="muted">{t("What each learner's parent has agreed to. Parents answer and confirm in their own portal; what the school wrote down counts as not yet confirmed until they do. A missing answer is never taken as a yes.")}</p></div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label={t("Consents")}>{tabs.map(([k, label, n]) => <Link key={label} href={href({ need: k, page: 1 })} aria-current={need === k ? "page" : undefined} className={need === k ? "btn btn-sm" : "btn-secondary btn-sm"}>{t(label)} ({n})</Link>)}</nav>
        <form className="flex items-end gap-2">{need && <input type="hidden" name="need" value={need} />}
          <div><label className="label" htmlFor="stream">{t("Class")}</label><select id="stream" name="stream" className="input" defaultValue={stream ?? ""}><option value="">{t("All classes")}</option>{streams.map((c) => <option key={c.id} value={c.id}>{streamLabel(c)}</option>)}</select></div>
          <button className="btn-secondary">{t("Show")}</button></form>
      </div>
      {!x.rows.length ? <div className="card muted">{t("No learners here.")}</div> : (
        <div className="card overflow-x-auto"><table className="w-full text-sm" data-testid="consents-table">
          <thead><tr><th className="p-2 text-start">{t("Learner")}</th>{CONSENT_FIELDS.map((f) => <th key={f} className="p-2 text-start align-bottom text-xs">{t(CONSENT_LABEL[f])}</th>)}</tr></thead>
          <tbody>{x.rows.map((r) => (
            <tr key={r.id} className="border-t border-stone-100">
              <td className="p-2"><Link className="font-medium underline" href={`/students/${r.id}?tab=compliance`}>{r.firstName} {r.lastName}</Link><span className="block text-xs text-stone-500">{r.className} · {r.studentNo}</span></td>
              {r.states.map((q) => { const k = q.value === null ? "missing" : q.value ? "yes" : "no", word = t(k === "missing" ? "Not answered yet" : k === "yes" ? "Yes" : "No");
                return <td key={q.field} className="p-2"><span className={MARK[k][1]}><span aria-hidden>{MARK[k][0]}</span> {word}</span>{q.status === "unconfirmed" && <span className="block text-xs text-stone-500">{t("not confirmed")}</span>}{q.status === "disputed" && <span className="block text-xs text-red-700">{t("the parent said no")}</span>}</td>; })}
            </tr>))}</tbody>
        </table></div>
      )}
      {x.total > PAGE && <div className="flex items-center gap-3 text-sm">{page > 1 && <Link className="btn-secondary btn-sm" href={href({ page: page - 1 })}>{t("Previous")}</Link>}<span>{fill(t("Page %s of %s"), page, Math.ceil(x.total / PAGE))}</span>{page * PAGE < x.total && <Link className="btn-secondary btn-sm" href={href({ page: page + 1 })}>{t("Next")}</Link>}</div>}
    </div>
  );
}
