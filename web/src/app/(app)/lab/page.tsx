import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { hostChoices, myGames, practiceSubjects } from "@/lib/games";
import { listActivities } from "@/lib/sim-activities";
import { SIMS } from "@/lib/sims";
import { GAME_MAX_QUESTIONS, GAME_MAX_SECONDS, GAME_MIN_QUESTIONS, GAME_MIN_SECONDS } from "@/lib/game-rules";
import { QuickForm } from "@/components/quick-form";
import { hostGame, joinWithCode, practise } from "./actions";

export const metadata: Metadata = { title: "Learning lab" };
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

/** Learning lab (C-EDU-081 onwards): class quiz games and practice from the question bank. */
export default async function Lab() {
  const ctx = await requirePage("learning.teach", "learning.study");
  const teach = ctx.perms.has("learning.teach"), study = ctx.perms.has("learning.study");
  const [choices, subjects, games, activities] = await Promise.all([teach ? hostChoices(ctx) : [], study ? practiceSubjects(ctx) : [], myGames(ctx), listActivities(ctx)]);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Learning lab</h1><p className="muted">Quiz games from the school&apos;s question bank, and science simulations with class activities.</p></div>

      {teach && (
        <section className="space-y-2">
          {choices.length ? (
            <QuickForm action={hostGame} title="Host a live quiz" cols={3} submit="Open the game" fields={[
              { name: "pick", label: "Class and subject", type: "select", required: true, options: choices },
              { name: "topic", label: "Topic (optional)", placeholder: "Photosynthesis" },
              { name: "title", label: "Title (optional)" },
              { name: "count", label: `Questions (${GAME_MIN_QUESTIONS} to ${GAME_MAX_QUESTIONS})`, type: "number", required: true, defaultValue: 10 },
              { name: "seconds", label: `Seconds a question (${GAME_MIN_SECONDS} to ${GAME_MAX_SECONDS})`, type: "number", required: true, defaultValue: 20 },
            ]} />
          ) : <p className="muted text-sm">You have no classes and subjects to host games for.</p>}
          <p className="muted text-xs">Questions come from the question bank&apos;s multiple-choice questions for that subject and class level. Students join with the six-digit code on your screen; a quicker right answer scores more (1,000 down to 500).</p>
        </section>
      )}

      {study && (
        <section className="grid gap-4 sm:grid-cols-2">
          <QuickForm action={joinWithCode} title="Join a game" submit="Join" fields={[{ name: "code", label: "Six-digit code", required: true, placeholder: "123456" }]} />
          {subjects.length
            ? <QuickForm action={practise} title="Practise on your own" submit="Start practice" fields={[{ name: "subjectId", label: "Subject", type: "select", required: true, options: subjects.map((x) => ({ value: x.id, label: `${x.name} (${x.n} questions)` })) }]} />
            : <div className="card"><h2 className="h2">Practise on your own</h2><p className="muted text-sm">There are no practice questions for your class yet.</p></div>}
        </section>
      )}

      <section className="space-y-2" id="sims">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="h2">Science simulations</h2><span className="flex gap-3 text-sm"><Link href="/lab/sims" className="underline">All {SIMS.length} simulations</Link><Link href="/lab/3d" className="underline">3D models and AR</Link></span></div>
        <p className="muted text-sm">{teach ? "Open a simulation, set it up and press Set this for a class to give students a question about it." : "Your teachers set simulation activities here; you can also try any simulation yourself."}</p>
        {!activities.length && <p className="muted text-sm">No simulation activities yet.</p>}
        {activities.length > 0 && <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>Activity</th><th>Due</th><th>{teach ? "Answers" : "Your answer"}</th></tr></thead>
          <tbody>{activities.map((a) => <tr key={a.id}><td><Link href={`/lab/sims/activity/${a.id}`} className="underline">{a.title}</Link><span className="muted block text-xs">{a.instructions.slice(0, 90)}</span></td><td>{a.dueOn ?? "—"}{a.closed ? " · closed" : ""}</td><td>{teach ? a.responses : a.answered ? "Sent" : "Not yet"}</td></tr>)}</tbody></table></div>}
      </section>

      <section className="space-y-2">
        <h2 className="h2">Your games</h2>
        {!games.length && <p className="muted text-sm">No games yet.</p>}
        {games.length > 0 && <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>Game</th><th>When</th><th>Players</th><th>Status</th><th className="text-right">Your score</th></tr></thead>
          <tbody>{games.map((g) => <tr key={g.id}><td><Link href={`/lab/games/${g.id}`} className="underline">{g.title}</Link>{g.hosting && g.code ? <span className="muted"> · code {g.code}</span> : null}</td><td>{when(g.createdAt)}</td><td>{g.mode === "practice" ? "Practice" : g.players}</td><td className="capitalize">{g.status === "finished" ? "Finished" : g.status === "lobby" ? "Waiting" : "Playing"}</td><td className="text-right tabular-nums">{g.myScore ?? "—"}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}
