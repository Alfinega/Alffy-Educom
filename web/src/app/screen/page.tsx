import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ActionForm, Submit } from "@/components/action-form";
import { LanguagePicker } from "@/components/language-picker";
import { getLoc, getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";
import { SCREEN_COOKIE, SECRET_STEP } from "@/lib/screen-rules";
import { boardOf, screenOf, type BoardData, type PollBoard } from "@/lib/shared-screens";
import { openWithCode, stopShowing } from "./actions";
import { Clock, FullScreen, Live } from "./live";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Shared screen"), robots: { index: false, follow: false } };
}
export const dynamic = "force-dynamic";

const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

/** A view-only board for a classroom or hall screen, opened with a code (C-EDU-123). It has no form but the code's. */
export default async function Screen() {
  const { t, locale } = await getT();
  const x = await screenOf((await cookies()).get(SCREEN_COOKIE)?.value);
  if (!x) {
    return (
      <main className="mx-auto grid min-h-screen max-w-md place-items-center p-6">
        <div className="card w-full space-y-4">
          <h1 className="h1">{t("Show a shared screen")}</h1>
          <p className="muted">{t("Type the code your school gave you. The screen shows notices, lessons or live votes, and nothing on it can be changed.")}</p>
          <ActionForm action={openWithCode} className="space-y-3">
            <div><label className="label" htmlFor="code">{t("Screen code")}</label>
              <input id="code" name="code" required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="input font-mono text-lg uppercase tracking-widest" placeholder="XXXX-XXXX-XXXX" dir="ltr" /></div>
            <Submit className="btn w-full">{t("Show it")}</Submit>
          </ActionForm>
          <LanguagePicker locale={locale} label={t("Language")} />
        </div>
      </main>
    );
  }
  const loc = await getLoc();
  const d = await boardOf(x.screen, x.school.timetable);
  const parts = [d.polls, d.lessons, d.notices, d.events].filter(Boolean).length;
  return (
    <main className="flex min-h-screen flex-col gap-6 p-4 sm:p-8" data-testid="screen">
      <Live endsAt={x.screen.expiresAt.getTime()} />
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-semibold lg:text-4xl">{x.school.name}</h1><p className="text-stone-500 lg:text-xl">{x.screen.name}</p></div>
        <Clock at={new Date().getTime()} />
      </header>
      <div className={`grid flex-1 content-start items-start gap-6 ${parts > 1 ? "lg:grid-cols-2" : ""}`}>
        {d.polls && <Votes polls={d.polls} loc={loc} t={t} />}
        {parts > (d.polls ? 1 : 0) && <div className={d.polls ? "space-y-6" : "contents"}>
        {d.lessons && <Lessons v={d.lessons} t={t} />}
        {d.notices && <section className="card space-y-3"><h2 className="text-xl font-semibold lg:text-2xl">{t("Announcements")}</h2>
          {d.notices.length ? d.notices.map((n) => <article key={n.id} className="border-t border-stone-100 pt-3 lg:text-lg"><h3 className="font-semibold">{n.title}</h3><p className="whitespace-pre-line text-stone-600">{n.body}</p></article>) : <p className="muted">{t("No announcements in the last two weeks.")}</p>}</section>}
        {d.events && <section className="card space-y-3"><h2 className="text-xl font-semibold lg:text-2xl">{t("Coming up")}</h2>
          {d.events.length ? <ul className="divide-y divide-stone-100 lg:text-lg">{d.events.map((e) => <li key={e.id} className="flex flex-wrap justify-between gap-x-4 py-2"><span className="font-medium">{e.title}{e.place && <span className="font-normal text-stone-500"> · {e.place}</span>}</span>
            <span className="tabular-nums text-stone-600">{new Date(`${e.day}T12:00:00Z`).toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}{e.time ? `, ${e.time}` : ""}</span></li>)}</ul> : <p className="muted">{t("Nothing on the calendar for the next two weeks.")}</p>}</section>}
        </div>}
        {parts === 0 && <p className="card muted">{t("There is nothing to show right now.")}</p>}
      </div>
      <footer className="flex flex-wrap items-center gap-4 text-sm text-stone-500"><span>{t("View only")}</span><FullScreen />
        <form action={stopShowing}><button className="underline">{t("Stop showing")}</button></form></footer>
    </main>
  );
}

type T = (en: string) => string;

function Votes({ polls, loc, t }: { polls: PollBoard[]; loc: string; t: T }) {
  const when = (d: Date) => d.toLocaleString(loc, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
  return (
    <section className="space-y-4">
      {!polls.length && <p className="card muted lg:text-lg">{t("No votes are open right now.")}</p>}
      {polls.map((p) => (
        <article key={p.id} className="card space-y-4" data-testid="screen-poll">
          <div><p className="text-stone-500">{p.election ? t("Election") : t("Poll")} · {p.state === "open" ? `${t("Closes")} ${when(p.closesAt)}` : p.state === "scheduled" ? `${t("Opens")} ${when(p.opensAt)}` : t("Closed")}</p>
            <h2 className="text-xl font-semibold lg:text-3xl">{p.title}</h2></div>
          {p.view === "held" || p.view === "exact" ? (
            <ul className="space-y-4">{p.rows.map((r) => (
              <li key={r.id} className="lg:text-xl"><div className="mb-1 flex justify-between gap-3"><span className={r.winner ? "font-semibold" : ""}>{r.label}</span><span className="tabular-nums">{r.votes} · {r.pct}%</span></div>
                <div className="h-4 rounded-full bg-stone-100 lg:h-6" aria-hidden><div className={`h-full rounded-full transition-[width] duration-700 ${r.winner ? "bg-brand-700" : "bg-brand-500"}`} style={{ width: `${r.pct}%` }} /></div></li>))}</ul>
          ) : (
            <ul className="space-y-1 lg:text-xl">{p.options.map((o) => <li key={o.id}><span className="font-medium">{o.label}</span>{o.detail && <span className="text-stone-500"> · {o.detail}</span>}</li>)}</ul>
          )}
          <p className="text-stone-500">{p.view === "hidden" ? (p.state === "scheduled" ? t("Voting hasn't started.") : t("Results show when voting closes."))
            : p.view === "few" ? fill(t("Totals show once %s people have voted, to keep the ballot secret."), SECRET_STEP)
            : p.view === "held" ? `${fill(t("%s votes counted."), p.total)} ${t("The figures move a few votes at a time, to keep the ballot secret.")}`
            : fill(t("%s votes counted."), p.total)}</p>
        </article>
      ))}
    </section>
  );
}

function Lessons({ v, t }: { v: NonNullable<BoardData["lessons"]>; t: T }) {
  return (
    <section className="card space-y-3"><h2 className="text-xl font-semibold lg:text-2xl">{v.className}{v.day ? ` · ${t(DAY[v.day])}` : ""}</h2>
      {v.rows.length ? <ol className="divide-y divide-stone-100 lg:text-lg">{v.rows.map((r) => (
        <li key={r.period} className={`flex items-baseline gap-4 px-2 py-2 ${r.period === v.now ? "rounded-lg bg-brand-50 font-semibold" : ""}`}><span className="w-16 tabular-nums text-stone-500">{r.time}</span><span className="flex-1">{r.subject}</span>{r.room && <span className="text-stone-500">{r.room}</span>}</li>))}</ol>
        : <p className="muted">{t("No lessons on the timetable today.")}</p>}</section>
  );
}
