"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { moveGame, sendAnswer } from "../../actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type View = {
  id: string; title: string; mode: "live" | "practice"; status: "lobby" | "question" | "reveal" | "finished"; code: string | null; host: boolean;
  index: number; total: number; seconds: number; timeLeftMs: number | null;
  question: { prompt: string; options: string[]; answer: number | null } | null;
  answered: number; players: number; counts: number[] | null;
  me: { score: number; rank: number | null; choice: number | null; correct: boolean | null; points: number | null } | null;
  leaderboard: { name: string; score: number; rank: number }[];
};

const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

/** The live quiz screen for both the host and the players. It asks the server for the game every 1.5 seconds. */
export function GameLive({ initial }: { initial: View }) {
  const t = useT();
  const [v, setV] = useState<View>(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [last, setLast] = useState<{ correct: boolean; prompt: string; answer: string; points: number } | null>(null);
  const [pending, start] = useTransition();
  const [left, setLeft] = useState<number | null>(initial.timeLeftMs);
  const fetchedAt = useRef(0);
  useEffect(() => { fetchedAt.current = Date.now(); }, []);

  const refresh = useCallback(async () => {
    const r = await fetch(`/api/games/${initial.id}`, { cache: "no-store" });
    if (!r.ok) return;
    const next = (await r.json()) as View;
    fetchedAt.current = Date.now();
    setV(next);
    setLeft(next.timeLeftMs);
  }, [initial.id]);

  useEffect(() => {
    if (v.status === "finished") return;
    const t = setInterval(refresh, 1500);
    return () => clearInterval(t);
  }, [refresh, v.status]);

  useEffect(() => {
    if (v.timeLeftMs == null) return;
    const t = setInterval(() => setLeft(Math.max(0, (v.timeLeftMs ?? 0) - (Date.now() - fetchedAt.current))), 250);
    return () => clearInterval(t);
  }, [v.timeLeftMs]);

  const step = (s: "start" | "reveal" | "next" | "end") => start(async () => { const r = await moveGame(v.id, s); setMsg(r?.error ?? null); await refresh(); });
  const answer = (choice: number) => start(async () => {
    const asked = v.question;
    const r = await sendAnswer(v.id, v.index, choice);
    if (!r) return;
    if (v.mode === "practice" && r.result) {
      // Practice goes straight on to the next question, so what this one's answer was stays on the page with it.
      const { correct, practicePoints, answer } = r.result;
      setLast({ correct, prompt: asked?.prompt ?? "", answer: answer != null ? `${LETTERS[answer]}. ${asked?.options[answer] ?? ""}` : "", points: practicePoints ?? 0 });
      setMsg(null);
      await refresh();
      return;
    }
    setMsg(r.error ?? (r.result ? (r.result.correct ? fill(t("Right! +%s"), r.result.points) : t("Not this time.")) : null));
    await refresh();
  });

  const q = v.question;
  return (
    <div className="space-y-4" data-testid="game-live" data-status={v.status}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="h1">{v.title}</h1>
        {v.host && v.code && <p className="text-lg">{t("Code:")}{" "}<span className="font-mono text-3xl font-bold tracking-widest" data-testid="game-code">{v.code}</span></p>}
      </div>
      <p className="muted text-sm">
        {v.status === "lobby" ? fill(t("Waiting to start. %s player%s joined."), v.players, v.players === 1 ? "" : "s") : v.status === "finished" ? t("Game over.") : fill(t("Question %s of %s"), v.index + 1, v.total)}
        {v.me && v.mode === "practice" ? fill(t(" · %s right so far"), v.me.score / 100) : ""}
        {v.me && v.mode === "live" && v.status !== "lobby" ? fill(t(" · Your score %s%s"), v.me.score, v.me.rank ? ` · place ${v.me.rank}` : "") : ""}
        {left != null && v.status === "question" ? fill(t(" · %s s left"), Math.ceil(left / 1000)) : ""}
        {v.host && v.status === "question" ? fill(t(" · %s of %s answered"), v.answered, v.players) : ""}
      </p>

      {last && (
        <div role="status" className={`rounded-lg border-s-4 px-3 py-2 text-sm ${last.correct ? "border-green-600 bg-green-50 text-green-900" : "border-red-600 bg-red-50 text-red-900"}`} data-testid="practice-result">
          <p className="font-semibold">{last.correct ? (last.points ? fill(t("Right! +%s points"), last.points) : t("Right again! This question's points are already yours.")) : t("Not this time.")}</p>
          <p>{last.prompt}</p><p>{t("The answer:")} <b>{last.answer}</b></p>
        </div>
      )}
      {v.mode === "practice" && v.status === "finished" && <p><Link href="/lab/practice" className="btn">{t("See your points and practise again")}</Link></p>}

      {q && (
        <section className="card space-y-3">
          <p className="text-lg font-medium">{q.prompt}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((o, i) => {
              const mine = v.me?.choice === i, right = q.answer === i;
              const tone = q.answer != null ? (right ? "border-green-600 bg-green-50" : mine ? "border-red-600 bg-red-50" : "") : mine ? "border-stone-900" : "";
              const canAnswer = !v.host && v.status === "question" && v.me?.choice == null && (left == null || left > 0);
              return (
                <button key={i} type="button" disabled={!canAnswer || pending} onClick={() => answer(i)} className={`rounded border p-3 text-left ${tone}`} data-testid={`option-${i}`}>
                  <span className="font-semibold">{LETTERS[i]}.</span> {o}
                  {v.counts && <span className="muted float-right text-sm">{v.counts[i]}</span>}
                </button>
              );
            })}
          </div>
          {v.me?.choice != null && v.status === "question" && v.mode === "live" && <p className="muted text-sm">{t("Answer sent. Wait for your teacher to show the answer.")}</p>}
        </section>
      )}

      {msg && <p className="text-sm" role="status">{msg}</p>}

      {v.host && v.status !== "finished" && (
        <div className="flex flex-wrap gap-2">
          {v.status === "lobby" && <button type="button" className="btn" disabled={pending} onClick={() => step("start")}>{t("Start the game")}</button>}
          {v.status === "question" && <button type="button" className="btn" disabled={pending} onClick={() => step("reveal")}>{t("Show the answer")}</button>}
          {v.status === "reveal" && <button type="button" className="btn" disabled={pending} onClick={() => step("next")}>{v.index + 1 >= v.total ? t("Finish") : t("Next question")}</button>}
          <button type="button" className="btn-secondary" disabled={pending} onClick={() => step("end")}>{t("End the game")}</button>
        </div>
      )}

      {v.mode === "live" && v.leaderboard.length > 0 && (
        <section className="card p-0">
          <table className="table text-sm"><thead><tr><th>{t("Place")}</th><th>{t("Player")}</th><th className="text-right">{t("Score")}</th></tr></thead>
            <tbody>{v.leaderboard.map((p, i) => <tr key={i}><td>{p.rank}</td><td>{p.name}</td><td className="text-right tabular-nums">{p.score}</td></tr>)}</tbody></table>
        </section>
      )}
    </div>
  );
}
