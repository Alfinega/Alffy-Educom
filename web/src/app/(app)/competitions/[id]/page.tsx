import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth";
import { competitionView, pickable } from "@/lib/competitions";
import { KIND_LABEL, STATUS_LABEL, stageNow } from "@/lib/competition-rules";
import { idParam } from "@/lib/ids";
import { streamLabel, streamsOf, todayUG, visibleStreamIds } from "@/lib/queries";
import { formatMoney } from "@/lib/money";
import { RowAction } from "@/components/quick-form";
import { closeCompetition } from "../actions";
import { dayText } from "../days";
import { AddLearners, Team } from "./team";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Competition") };
}

/** One competition (C-EDU-113): its stages, the family's own entry, and for teachers the team. */
export default async function Competition({ params, searchParams }: PageProps<"/competitions/[id]">) {
  const { t, locale } = await getT();
  const ctx = await requirePage("learning.teach", "learning.study", "portal");
  const c = await competitionView(ctx, idParam((await params).id)).catch(() => null);
  if (!c) notFound();
  const cls = String((await searchParams).class ?? "");
  const teach = ctx.perms.has("learning.teach"), now = stageNow(c.stages, todayUG()), own = c.entries.filter((e) => e.own);
  const [streams, visible, learners] = c.mayAdd ? await Promise.all([streamsOf(ctx.school.id), visibleStreamIds(ctx), cls ? pickable(ctx, c.id, cls) : []]) : [[], null, []];
  const classes = visible ? streams.filter((x) => visible.includes(x.id)) : streams;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><Link href="/competitions" className="text-sm text-stone-500">{t("← School competitions")}</Link><h1 className="h1">{c.name}</h1>
          <p className="muted">{[t(KIND_LABEL[c.kind]), c.organiser, c.fee ? `${t("Fee for each learner")}: ${formatMoney(c.fee, ctx.school.currency)}` : "", c.closedAt ? t("Team closed") : ""].filter(Boolean).join(" · ")}</p></div>
        {c.manage && (
          <div className="flex flex-wrap gap-2">
            <Link href={`/competitions/${c.id}/edit`} className="btn-secondary btn-sm">{t("Change")}</Link>
            {c.entries.length > 0 && <a href={`/api/competitions/team?id=${c.id}`} className="btn-secondary btn-sm">{t("Download the team")}</a>}
            {ctx.perms.has("announce.send") && <Link href="/events/slips" className="btn-secondary btn-sm">{t("Ask parents to agree")}</Link>}
            <RowAction action={closeCompetition} hidden={{ id: c.id, closed: c.closedAt ? "0" : "1" }} label={c.closedAt ? t("Open the team again") : t("Close the team")} />
          </div>
        )}
      </div>

      {own.map((e) => (
        <section key={e.id} className="card space-y-1 border-brand-500">
          <h2 className="h2">{e.name}</h2>
          <p className="text-sm">{t(STATUS_LABEL[e.status])} · {t("Stage reached")}: {c.stages[e.stage].name}{e.category && ` · ${e.category}`}</p>
          {e.result && <p className="font-medium">{e.result}</p>}
          {c.fee > 0 && <p className="text-sm text-stone-600">{e.feeReceived ? t("The school has marked the fee as received.") : t("The school hasn't marked the fee as received yet.")}</p>}
        </section>
      ))}

      {c.details && <p className="card whitespace-pre-wrap text-sm">{c.details}</p>}
      <section className="card space-y-3"><h2 className="h2">{t("Stages")}</h2>
        <ol className="space-y-2">{c.stages.map((x, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">{i + 1}. {x.name}</span><span className="text-stone-600">{dayText(locale, x.startsOn, x.endsOn)}</span>
            {i === now.index && now.when !== "after" && <span className="badge">{now.when === "during" ? t("Now") : t("Next")}</span>}</li>
        ))}</ol></section>

      {teach && (
        <section className="space-y-3"><h2 className="h2">{t("Team")} ({c.team})</h2>
          {!c.manage && <p className="muted text-sm">{t("You see learners from classes you teach and those you added.")}</p>}
          <Team id={c.id} manage={c.manage} fee={c.fee > 0} stages={c.stages.map((x) => x.name)} categories={c.categories}
            rows={c.entries.map((e) => ({ id: e.id, name: e.name, className: e.className, category: e.category, stage: c.stages[e.stage].name, status: e.status, result: e.result, feeReceived: e.feeReceived, mayRemove: e.mayRemove }))} />
        </section>
      )}

      {c.mayAdd && (
        <section className="card space-y-3"><h2 className="h2">{t("Add learners")}</h2>
          <form className="flex flex-wrap items-end gap-3">
            <div className="min-w-48"><label className="label" htmlFor="class">{t("Class")}</label><select id="class" name="class" className="input" defaultValue={cls}><option value="">{t("Choose…")}</option>{classes.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}</select></div>
            <button className="btn-secondary">{t("Show the class")}</button>
          </form>
          {cls && <AddLearners key={cls} id={c.id} learners={learners} categories={c.categories} />}
        </section>
      )}
    </div>
  );
}
