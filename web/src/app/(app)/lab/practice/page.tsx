import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { board, listChallenges, myProgress, type Period, type Scope } from "@/lib/practice";
import { DIFFICULTIES, DIFFICULTY_LABEL, LANGUAGES, LANGUAGE_LABEL, type Difficulty, type Language } from "@/lib/practice-rules";
import { assignableClasses } from "@/lib/video-lessons";
import { BarList, StatTile } from "@/components/charts";
import { RowAction } from "@/components/quick-form";
import { switchBoard } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { dateLocale } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Coding practice") };
}

type Search = { language?: string; level?: string; show?: string; q?: string; board?: string; period?: string };

/** Coding practice (C-EDU-112): challenges with points, a streak, a monthly chart and the school's leaderboard. */
export default async function Practice({ searchParams }: { searchParams: Promise<Search> }) {
  const { t, locale } = await getT();
  const ctx = await requirePage("learning.teach", "learning.study");
  const sp = await searchParams;
  const teach = ctx.perms.has("learning.teach"), study = ctx.perms.has("learning.study");
  const scope: Scope = study && sp.board !== "school" ? "class" : "school", period: Period = sp.period === "all" ? "all" : "month";
  const [all, me, top, classes] = await Promise.all([listChallenges(ctx), study ? myProgress(ctx) : null, board(ctx, scope, period), teach ? assignableClasses(ctx) : []]);
  const language = (LANGUAGES as readonly string[]).includes(sp.language ?? "") ? (sp.language as Language) : undefined;
  const level = (DIFFICULTIES as readonly string[]).includes(sp.level ?? "") ? (sp.level as Difficulty) : undefined;
  const q = (sp.q ?? "").trim().toLowerCase();
  const rows = all.filter((c) => (!language || c.language === language) && (!level || c.difficulty === level) && (!q || c.title.toLowerCase().includes(q))
    && (sp.show === "solved" ? c.solved : sp.show === "todo" ? !c.solved : sp.show === "school" ? c.own : true));
  const link = (over: Partial<Search>) => { const p = new URLSearchParams(Object.entries({ ...sp, ...over }).filter(([, v]) => v) as [string, string][]); return `/lab/practice${p.size ? `?${p}` : ""}`; };
  const month = new Intl.DateTimeFormat(dateLocale(locale), { month: "short", timeZone: "UTC" });
  const tab = (on: boolean) => (on ? "btn btn-sm" : "btn-secondary btn-sm");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><Link href="/lab" className="text-sm text-stone-500">{t("← Learning lab")}</Link><h1 className="h1">{t("Coding practice")}</h1>
          <p className="muted">{study ? t("Write Python or JavaScript, run it here and earn points for each challenge you solve.") : t("Challenges your students solve in Python or JavaScript, with points. You can add your own.")}</p></div>
        {teach && <Link href="/lab/practice/new" className="btn">{t("Add a challenge")}</Link>}
      </div>

      {me && (
        <section className="grid gap-4 lg:grid-cols-[1fr_1fr]" aria-label={t("Your progress")}>
          <div className="grid grid-cols-2 gap-3">
            <StatTile label="Points" value={me.points} />
            <StatTile label="Solved" value={fill(t("%s of %s"), me.solved, me.total)} />
            <StatTile label="Streak" value={fill(t("%s days"), me.streak.now)} note={me.streak.now > 0 && !me.streak.today ? t("Practise today to keep it going.") : fill(t("Best: %s days"), me.streak.best)} />
            <StatTile label="Your place" value={top.me ? top.me.place : "—"} note={top.me ? fill(t("of %s"), top.players) : t("Solve one to get a place.")} />
          </div>
          <div className="card space-y-3"><h2 className="h2">{t("Solved each month")}</h2>
            <BarList rows={me.months.map((m, i) => ({ label: month.format(new Date(`${m.month}-01T00:00:00Z`)), value: m.solved, strong: i === me.months.length - 1 }))} max={Math.max(5, ...me.months.map((m) => m.solved))} /></div>
        </section>
      )}

      {teach && classes.length > 0 && (
        <form action="/lab/practice/class" className="card flex flex-wrap items-end gap-3">
          <div className="min-w-48"><label className="label" htmlFor="class">{t("See how a class is getting on")}</label>
            <select id="class" name="c" className="input">{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <button className="btn-secondary">{t("Open")}</button>
        </form>
      )}

      <section className="space-y-3" aria-labelledby="challenges">
        <h2 id="challenges" className="h2">{t("Challenges")} ({rows.length})</h2>
        <form className="flex flex-wrap items-end gap-3" role="search">
          <div><label className="label" htmlFor="language">{t("Coding language")}</label><select id="language" name="language" className="input" defaultValue={language ?? ""}><option value="">{t("All")}</option>{LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}</select></div>
          <div><label className="label" htmlFor="level">{t("Difficulty")}</label><select id="level" name="level" className="input" defaultValue={level ?? ""}><option value="">{t("All")}</option>{DIFFICULTIES.map((d) => <option key={d} value={d}>{t(DIFFICULTY_LABEL[d])}</option>)}</select></div>
          <div><label className="label" htmlFor="show">{t("Show")}</label><select id="show" name="show" className="input" defaultValue={sp.show ?? ""}><option value="">{t("All")}</option>{study && <><option value="todo">{t("Not solved yet")}</option><option value="solved">{t("Solved")}</option></>}<option value="school">{t("From this school")}</option></select></div>
          <div className="min-w-40 flex-1"><label className="label" htmlFor="q">{t("Search")}</label><input id="q" name="q" className="input" defaultValue={sp.q ?? ""} /></div>
          <button className="btn-secondary">{t("Filter")}</button>
        </form>
        {rows.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="challenges">
            {rows.map((c) => (
              <li key={c.key} className="card space-y-1.5">
                <div className="flex items-start justify-between gap-2"><Link href={`/lab/practice/${c.key}`} className="font-semibold underline">{c.title}</Link>{c.solved && <span className="badge">{t("Solved")}</span>}</div>
                <p className="muted">{LANGUAGE_LABEL[c.language]} · {t(DIFFICULTY_LABEL[c.difficulty])} · {fill(t("%s points"), c.points)}{!c.live ? t(" · hidden from students") : ""}</p>
                <p className="text-xs text-stone-500">{study && c.tries > 0 ? `${fill(t("Your tries: %s"), c.tries)} · ` : ""}{c.triedBy > 0 ? fill(t("%s of %s students solved it"), c.solvedBy, c.triedBy) : t("Nobody has tried it yet")}</p>
              </li>
            ))}
          </ul>
        ) : <p className="muted">{t("No challenges match. Change the filters.")}</p>}
      </section>

      {(top.on || teach) && (
        <section className="space-y-3" aria-labelledby="board">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="board" className="h2">{t("Leaderboard")}</h2>
            <nav className="flex flex-wrap gap-2" aria-label={t("Leaderboard")}>
              {study && <><Link className={tab(scope === "class")} href={link({ board: undefined })}>{t("My class")}</Link><Link className={tab(scope === "school")} href={link({ board: "school" })}>{t("Whole school")}</Link></>}
              <Link className={tab(period === "month")} href={link({ period: undefined })}>{t("This month")}</Link><Link className={tab(period === "all")} href={link({ period: "all" })}>{t("All time")}</Link>
            </nav></div>
          {top.rows.length ? (
            <div className="card overflow-x-auto p-0"><table className="table" data-testid="board"><thead><tr><th>{t("Place")}</th><th>{t("Student")}</th><th>{t("Class")}</th><th className="text-right">{t("Solved")}</th><th className="text-right">{t("Points")}</th></tr></thead>
              <tbody>{[...top.rows, ...(top.me && top.me.place > 10 && !top.rows.some((r) => r.me) ? [top.me] : [])].map((r, i) => <tr key={i} className={r.me ? "bg-brand-50 font-semibold" : ""}><td className="tabular-nums">{r.place}</td><td>{r.name}{r.me ? ` ${t("(you)")}` : ""}</td><td>{r.className}</td><td className="text-right tabular-nums">{r.solved}</td><td className="text-right tabular-nums">{r.points}</td></tr>)}</tbody></table></div>
          ) : <p className="muted">{t("No points yet. The first student to solve a challenge leads.")}</p>}
          <p className="muted text-xs">{t("Shows first names and one initial, only inside this school. It never counts towards marks or report cards.")}</p>
          {ctx.perms.has("settings.manage") && <div className="flex flex-wrap items-center gap-3 text-sm"><span>{top.on ? t("Students can see the leaderboard.") : t("The leaderboard is hidden from students.")}</span><RowAction action={switchBoard} hidden={{ on: top.on ? "0" : "1" }} label={top.on ? t("Hide it from students") : t("Show it to students")} /></div>}
        </section>
      )}
    </div>
  );
}
