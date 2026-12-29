import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { board, myProgress, practiceList, type Period, type Scope } from "@/lib/practice";
import { FIRST_TRY, LATER_TRY } from "@/lib/practice-rules";
import { assignableClasses } from "@/lib/video-lessons";
import { BarList, StatTile } from "@/components/charts";
import { ProgressBar } from "@/components/progress-bar";
import { RowAction } from "@/components/quick-form";
import { practise } from "../actions";
import { switchBoard } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { dateLocale } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Subject practice") };
}

type Search = { board?: string; period?: string };

/** Subject practice (C-EDU-118): revision questions from the school's question bank, with points, a streak and a top ten. */
export default async function Practice({ searchParams }: { searchParams: Promise<Search> }) {
  const { t, locale } = await getT();
  const ctx = await requirePage("learning.teach", "learning.study");
  const sp = await searchParams;
  const teach = ctx.perms.has("learning.teach"), study = ctx.perms.has("learning.study");
  const scope: Scope = study && sp.board !== "school" ? "class" : "school", period: Period = sp.period === "all" ? "all" : "month";
  const [subjects, me, top, classes] = await Promise.all([practiceList(ctx), study ? myProgress(ctx) : null, board(ctx, scope, period), teach ? assignableClasses(ctx) : []]);
  const link = (over: Search) => { const p = new URLSearchParams(Object.entries({ board: sp.board, period: sp.period, ...over }).filter(([, v]) => v) as [string, string][]); return `/lab/practice${p.size ? `?${p}` : ""}`; };
  const month = new Intl.DateTimeFormat(dateLocale(locale), { month: "short", timeZone: "UTC" });
  const tab = (on: boolean) => (on ? "btn btn-sm" : "btn-secondary btn-sm");
  return (
    <div className="space-y-6">
      <div><Link href="/lab" className="text-sm text-stone-500">{t("← Learning lab")}</Link><h1 className="h1">{t("Subject practice")}</h1>
        <p className="muted">{study ? fill(t("Revise any subject with questions from your teachers. A right answer gives %s points the first time you meet a question, and %s after a miss."), FIRST_TRY, LATER_TRY) : t("Students revise with your school's question bank, ten questions at a time, and earn points for right answers.")}</p></div>

      {study && (
        <section className="space-y-3" aria-labelledby="subjects"><h2 id="subjects" className="h2">{t("Choose a subject")}</h2>
          {subjects.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="practice-subjects">{subjects.map((x) => (
              <li key={x.id} className="card space-y-2 text-sm"><b>{x.name}</b><ProgressBar label={fill(t("%s of %s questions right"), x.right, x.questions)} percent={Math.floor((x.right / x.questions) * 100)} />
                <RowAction action={practise} hidden={{ subjectId: x.id }} label={t("Start practice")} className="btn btn-sm" /></li>
            ))}</ul>
          ) : <p className="card text-sm text-stone-600">{t("There are no practice questions for your class yet. They show here once your teachers add at least three multiple-choice questions in a subject.")}</p>}
        </section>
      )}

      {me && (
        <section className="grid gap-4 lg:grid-cols-[1fr_1fr]" aria-label={t("Your progress")}>
          <div className="grid grid-cols-2 gap-3">
            <StatTile label="Points" value={me.points} />
            <StatTile label="Questions right" value={me.solved} />
            <StatTile label="Streak" value={fill(t("%s days"), me.streak.now)} note={me.streak.now > 0 && !me.streak.today ? t("Practise today to keep it going.") : fill(t("Best: %s days"), me.streak.best)} />
            <StatTile label="Your place" value={top.me ? top.me.place : "—"} note={top.me ? fill(t("of %s"), top.players) : top.on ? t("Get one right to have a place.") : undefined} />
          </div>
          <div className="card space-y-3"><h2 className="h2">{t("Questions right each month")}</h2>
            <BarList rows={me.months.map((m, i) => ({ label: month.format(new Date(`${m.month}-01T00:00:00Z`)), value: m.solved, strong: i === me.months.length - 1 }))} max={Math.max(5, ...me.months.map((m) => m.solved))} /></div>
        </section>
      )}

      {teach && (
        <section className="card space-y-3 text-sm"><h2 className="h2">{t("Give your students questions")}</h2>
          <p>{t("Practice uses the multiple-choice questions in the question bank. A subject opens to a class once it has three for that class level. Students see the right answer after each one.")}</p>
          <p><Link href="/exams/bank" className="font-medium text-brand-700 underline">{t("Open the question bank")}</Link></p></section>
      )}

      {teach && classes.length > 0 && (
        <form action="/lab/practice/class" className="card flex flex-wrap items-end gap-3">
          <div className="min-w-48"><label className="label" htmlFor="class">{t("See how a class is getting on")}</label>
            <select id="class" name="c" className="input">{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <button className="btn-secondary">{t("Open")}</button>
        </form>
      )}

      {(top.on || teach) && (
        <section className="space-y-3" aria-labelledby="board">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="board" className="h2">{t("Leaderboard")}</h2>
            <nav className="flex flex-wrap gap-2" aria-label={t("Leaderboard")}>
              {study && <><Link className={tab(scope === "class")} href={link({ board: undefined })}>{t("My class")}</Link><Link className={tab(scope === "school")} href={link({ board: "school" })}>{t("Whole school")}</Link></>}
              <Link className={tab(period === "month")} href={link({ period: undefined })}>{t("This month")}</Link><Link className={tab(period === "all")} href={link({ period: "all" })}>{t("All time")}</Link>
            </nav></div>
          {top.rows.length ? (
            <div className="card overflow-x-auto p-0"><table className="table" data-testid="board"><thead><tr><th>{t("Place")}</th><th>{t("Student")}</th><th>{t("Class")}</th><th className="text-right">{t("Questions right")}</th><th className="text-right">{t("Points")}</th></tr></thead>
              <tbody>{[...top.rows, ...(top.me && top.me.place > 10 && !top.rows.some((r) => r.me) ? [top.me] : [])].map((r, i) => <tr key={i} className={r.me ? "bg-brand-50 font-semibold" : ""}><td className="tabular-nums">{r.place}</td><td>{r.name}{r.me ? ` ${t("(you)")}` : ""}</td><td>{r.className}</td><td className="text-right tabular-nums">{r.solved}</td><td className="text-right tabular-nums">{r.points}</td></tr>)}</tbody></table></div>
          ) : <p className="muted">{t("No points yet. The first right answer leads.")}</p>}
          <p className="muted text-xs">{t("Shows first names and one initial, only inside this school. It never counts towards marks or report cards.")}</p>
          {ctx.perms.has("settings.manage") && <div className="flex flex-wrap items-center gap-3 text-sm"><span>{top.on ? t("Students can see the leaderboard.") : t("The leaderboard is hidden from students.")}</span><RowAction action={switchBoard} hidden={{ on: top.on ? "0" : "1" }} label={top.on ? t("Hide it from students") : t("Show it to students")} /></div>}
        </section>
      )}
    </div>
  );
}
