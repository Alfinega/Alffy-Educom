import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { listCompetitions } from "@/lib/competitions";
import { KIND_LABEL, stageNow } from "@/lib/competition-rules";
import { todayUG } from "@/lib/queries";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { dayText } from "./days";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("School competitions") };
}

/** Contests of every kind the school takes part in (C-EDU-113, C-EDU-119): running and coming ones first, past ones below. */
export default async function Competitions() {
  const { t, locale } = await getT();
  const ctx = await requirePage("learning.teach", "learning.study", "portal");
  const today = todayUG(), teach = ctx.perms.has("learning.teach");
  const all = (await listCompetitions(ctx)).map((c) => ({ ...c, now: stageNow(c.stages, today) }));
  const next = (c: (typeof all)[number]) => c.stages[c.now.index].startsOn;
  const current = all.filter((c) => c.now.when !== "after").sort((a, b) => next(a).localeCompare(next(b))), past = all.filter((c) => c.now.when === "after").sort((a, b) => next(b).localeCompare(next(a)));
  const list = (rows: typeof all) => (
    <ul className="grid gap-3 lg:grid-cols-2">
      {rows.map((c) => { const st = c.stages[c.now.index]; return (
        <li key={c.id}><Link href={`/competitions/${c.id}`} className="card block h-full space-y-2 hover:border-brand-500">
          <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-semibold">{c.name}</h3><span className="flex flex-wrap gap-1"><span className="badge">{t(KIND_LABEL[c.kind])}</span>{c.closedAt && c.now.when !== "after" && <span className="badge">{t("Team closed")}</span>}</span></div>
          {c.organiser && <p className="text-sm text-stone-600">{c.organiser}</p>}
          <p className="text-sm">{c.now.when === "during" ? t("Now") : c.now.when === "before" ? t("Next") : t("Ended")}: {st.name}, {dayText(locale, st.startsOn, st.endsOn)}</p>
          {c.mine.length > 0 && <p className="text-sm font-medium text-brand-700">{fill(t("In the team: %s"), c.mine.join(", "))}</p>}
          {c.team !== null && <p className="text-sm text-stone-600">{fill(t("Learners in the team: %s"), c.team)}</p>}
        </Link></li>
      ); })}
    </ul>
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="h1">{t("School competitions")}</h1><p className="muted">{teach ? t("Sports, debate, music, dance and drama, science fairs, quizzes and any other contest: their stages, and the learners in each team.") : t("Sports, debate, music, dance and drama, science fairs and quizzes the school takes part in. Open one to see its stages and your entry.")}</p></div>
        {teach && <Link href="/competitions/new" className="btn">{t("Add a competition")}</Link>}
      </div>
      {current.length ? list(current) : <p className="card text-stone-500">{t("No competitions coming up.")}</p>}
      {past.length > 0 && <section className="space-y-3"><h2 className="h2">{t("Past competitions")}</h2>{list(past)}</section>}
    </div>
  );
}
