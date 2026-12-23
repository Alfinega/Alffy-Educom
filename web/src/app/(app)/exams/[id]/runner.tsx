"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveAnswers, submitExam } from "../actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type Question = { id: string; kind: string; prompt: string; options: string[]; marks: number };
const letter = (i: number) => String.fromCharCode(65 + i);
const fmt = (ms: number) => { const t = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`; };

/** The student's exam: autosave every 30 s and after changes, a copy on the device, a countdown, and a two-step submit. */
export function ExamRunner({ attemptId, questions, initial, deadline, serverNow }: {
  attemptId: string; questions: Question[]; initial: Record<string, string>; deadline: string; serverNow: string;
}) {
  const t = useT();
  const router = useRouter();
  const key = `educom-exam:${attemptId}`;
  const [answers, setAnswers] = useState<Record<string, string>>(initial);
  const [end, setEnd] = useState(() => new Date(deadline).getTime());
  const [skew] = useState(() => new Date(serverNow).getTime() - Date.now());
  const [now, setNow] = useState(() => Date.now() + skew);
  const [status, setStatus] = useState<string>("All answers saved.");
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const dirty = useRef(false), focusLost = useRef(0), latest = useRef(answers), busy = useRef(false);

  useEffect(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? "null");
      // Restoring answers kept on this device after a reload or a dropped connection: an external store, read once.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (kept && typeof kept === "object") { setAnswers((a) => ({ ...a, ...kept })); dirty.current = true; }
    } catch { /* ignore */ }
  }, [key]);
  useEffect(() => { latest.current = answers; try { localStorage.setItem(key, JSON.stringify(answers)); } catch { /* storage full or blocked */ } }, [answers, key]);

  const finish = useCallback(() => { setDone(true); try { localStorage.removeItem(key); } catch { /* ignore */ } router.refresh(); }, [key, router]);

  const save = useCallback(async () => {
    if (busy.current || done) return;
    busy.current = true;
    const lost = focusLost.current; focusLost.current = 0;
    const r = await saveAnswers(attemptId, latest.current, lost).catch(() => ({ ok: false, error: "You're offline. Answers are kept on this device and will be sent when you're back." } as const));
    busy.current = false;
    if (r.ok) { dirty.current = false; if ("deadline" in r && r.deadline) setEnd(new Date(r.deadline).getTime()); setStatus(fill(t("Saved at %s."), new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }))); }
    else { focusLost.current += lost; if ("submitted" in r && r.submitted) { setStatus(r.error ?? t("Submitted.")); finish(); } else setStatus(r.error ?? t("Couldn't save.")); }
  }, [t, attemptId, done, finish]);

  const submit = useCallback(async () => {
    if (done) return;
    setStatus(t("Submitting…"));
    const r = await submitExam(attemptId, latest.current).catch(() => ({ ok: false, error: "Couldn't submit. Check your connection and try again; your answers are safe on this device." } as const));
    if (r.ok) finish(); else { setStatus(r.error ?? t("Couldn't submit.")); setConfirming(false); }
  }, [t, attemptId, done, finish]);

  useEffect(() => { const t = setInterval(() => { if (dirty.current) void save(); }, 30_000); return () => clearInterval(t); }, [save]);
  useEffect(() => { const t = setTimeout(() => { if (dirty.current) void save(); }, 4000); return () => clearTimeout(t); }, [answers, save]);
  useEffect(() => {
    const t = setInterval(() => { const n = Date.now() + skew; setNow(n); if (n >= end) void submit(); }, 1000);
    return () => clearInterval(t);
  }, [skew, end, submit]);
  useEffect(() => {
    const away = () => { if (document.visibilityState === "hidden") { focusLost.current += 1; dirty.current = true; } };
    const online = () => { dirty.current = true; void save(); };
    document.addEventListener("visibilitychange", away); window.addEventListener("online", online);
    return () => { document.removeEventListener("visibilitychange", away); window.removeEventListener("online", online); };
  }, [save]);

  const set = (id: string, v: string) => { dirty.current = true; setAnswers((a) => ({ ...a, [id]: v })); };
  const left = end - now;
  const answered = questions.filter((q) => (answers[q.id] ?? "").trim()).length;
  if (done) return <p className="card">{t("Submitted. Your answers are locked.")}</p>;

  return (
    <div className="space-y-4">
      <div className="sticky top-14 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl sm:top-16 border bg-white/95 p-3 text-sm shadow-sm backdrop-blur">
        <span className={`font-mono text-lg font-semibold ${left < 5 * 60_000 ? "text-red-700" : ""}`} aria-live="polite" data-testid="countdown">{fmt(left)}</span>
        <span className="muted" data-testid="save-status">{answered}/{questions.length}{" "}{t("answered ·")}{" "}{status}</span>
      </div>
      {questions.map((q, n) => (
        <fieldset key={q.id} className="card space-y-2 text-sm">
          <legend className="sr-only">{t("Question")}{" "}{n + 1}</legend>
          <div className="flex justify-between gap-2"><b className="whitespace-pre-wrap">{n + 1}. {q.prompt}</b><span className="muted whitespace-nowrap text-xs">{q.marks} mark{q.marks === 1 ? "" : "s"}</span></div>
          {q.kind === "mcq" ? q.options.map((o, i) => (
            <label key={i} className="flex items-start gap-2 rounded-lg p-1 hover:bg-stone-50">
              <input type="radio" name={`q-${q.id}`} checked={answers[q.id] === String(i)} onChange={() => set(q.id, String(i))} /> <span>{letter(i)}. {o}</span>
            </label>
          )) : <textarea aria-label={fill(t("Answer to question %s"), n + 1)} className="input min-h-28" value={answers[q.id] ?? ""} maxLength={10000} onChange={(ev) => set(q.id, ev.target.value)} />}
        </fieldset>
      ))}
      <div className="card flex flex-wrap items-center gap-3">
        {!confirming ? <button type="button" className="btn" onClick={() => setConfirming(true)}>{t("Submit exam")}</button> : (<>
          <span className="text-sm">{t("Submit now?")}{" "}{answered < questions.length ? fill(t("%s question(s) unanswered. "), questions.length - answered) : ""}{t("You can't change answers afterwards.")}</span>
          <button type="button" className="btn" onClick={() => void submit()}>{t("Yes, submit")}</button>
          <button type="button" className="btn-secondary" onClick={() => setConfirming(false)}>{t("Keep working")}</button>
        </>)}
        <button type="button" className="btn-secondary ml-auto" onClick={() => { dirty.current = true; void save(); }}>{t("Save now")}</button>
      </div>
    </div>
  );
}
