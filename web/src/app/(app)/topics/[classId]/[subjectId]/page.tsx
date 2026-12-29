import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth";
import { idParam } from "@/lib/ids";
import { subjectProgress } from "@/lib/topic-progress";
import { STATE_LABEL, type TopicStateName } from "@/lib/topic-progress-rules";
import { ProgressBar } from "@/components/progress-bar";
import { RowAction } from "@/components/quick-form";
import { currentTerm, todayUG } from "@/lib/queries";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { dateLocale } from "@/lib/i18n-format";
import { takeOff } from "../../actions";
import { RecordForm } from "../../record-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Topic progress") };
}

const LOOK: Record<TopicStateName, string> = { covered: "bg-green-100 text-green-800", started: "bg-amber-100 text-amber-800", not_started: "" };

/** One class and subject, topic by topic, with the lessons recorded under each (C-EDU-117). */
export default async function ClassTopics({ params }: PageProps<"/topics/[classId]/[subjectId]">) {
  const { t, locale } = await getT();
  const ctx = await requirePage("grades.enter", "learning.study", "portal", "settings.manage");
  const p = await params;
  const v = await subjectProgress(ctx, idParam(p.classId), idParam(p.subjectId));
  if (!v) notFound();
  const { progress: g, topics } = v, today = todayUG(), term = await currentTerm(ctx.school.id);
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(dateLocale(locale), { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Kampala" });
  // The first topic of this term that isn't covered yet is most likely the one just taught.
  const next = topics.find((x) => x.term === term?.number && x.state !== "covered") ?? topics.find((x) => x.state !== "covered");
  return (
    <div className="space-y-6">
      <div><Link href="/topics" className="text-sm text-stone-500">{t("← Topic progress")}</Link><h1 className="h1">{g.subject}</h1><p className="muted">{g.className}</p></div>
      {topics.length > 0 && <div className="card text-sm"><ProgressBar label={fill(t("%s of %s topics covered"), g.covered, g.topics)} percent={g.percent} /></div>}
      {!topics.length && (
        <div className="card space-y-2 text-sm"><p>{t("The school hasn't loaded this class's topics yet. They show here once it has.")}</p>
          {v.asStaff && <p><Link href={`/curriculum/topics?subject=${g.subjectId}&level=${g.levelId}`} className="font-medium text-brand-700 underline">{t("Load topics on Topics and competencies")}</Link></p>}</div>
      )}
      {v.canRecord && topics.length > 0 && (
        <RecordForm classId={g.classId} today={today} min={v.year.startsOn} max={today < v.year.endsOn ? today : v.year.endsOn} start={next?.id ?? topics[0].id}
          terms={[1, 2, 3].map((n) => ({ label: `${t("Term")} ${n}`, topics: topics.filter((x) => x.term === n).map((x) => ({ id: x.id, title: x.title })) })).filter((x) => x.topics.length)} />
      )}
      {[1, 2, 3].map((n) => {
        const own = topics.filter((x) => x.term === n);
        return own.length > 0 && (
          <section key={n} className="space-y-2"><h2 className="text-lg font-semibold">{t("Term")} {n}</h2>
            <ul className="space-y-2">{own.map((x) => (
              <li key={x.id} className="card space-y-2 text-sm" data-testid="topic-progress">
                <div className="flex flex-wrap items-start justify-between gap-2"><b>{x.title}</b><span className={`badge ${LOOK[x.state]}`}>{t(STATE_LABEL[x.state])}</span></div>
                <p className="text-stone-600">{x.competency}</p>
                {x.lessons.length > 0 && <ul className="space-y-1 border-s-2 border-stone-200 ps-3">{x.lessons.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-start justify-between gap-2"><span className="min-w-0"><span className="font-medium">{day(l.taughtOn)}</span>{l.finished && <span className="text-green-800"> · {t("finished the topic")}</span>}{l.by && <span className="text-stone-500"> · {l.by}</span>}{l.note && <span className="block whitespace-pre-wrap break-words text-stone-700">{l.note}</span>}</span>
                    {v.canRecord && <RowAction action={takeOff} hidden={{ id: l.id }} label={t("Take off")} />}</li>
                ))}</ul>}
              </li>
            ))}</ul></section>
        );
      })}
    </div>
  );
}
