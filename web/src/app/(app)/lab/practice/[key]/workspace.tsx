"use client";
import { useEffect, useRef, useState } from "react";
import { PYTHON_MEGABYTES, pythonText } from "@/lib/practice-python";
import { pythonIsHere, runPython, warmPython } from "@/lib/practice-python-runner";
import { runCode, type Run } from "@/lib/practice-js-runner";
import { closeHint, sameOutput, sameValue } from "@/lib/practice-rules";
import { useT } from "@/lib/i18n-client";
import { sendCode } from "../actions";

type OpenCase = { args: unknown[]; hidden: boolean; expected?: unknown };
type Verdict = Awaited<ReturnType<typeof sendCode>>;
const json = (v: unknown) => JSON.stringify(v) ?? "nothing";
const fill = (line: string, ...v: (string | number)[]) => v.reduce<string>((a, x) => a.replace("%s", String(x)), line);

const Lines = ({ name, text }: { name: string; text: unknown }) => (
  <div><dt className="text-xs text-stone-500">{name}</dt><dd><pre className="mt-1 max-h-48 overflow-auto rounded bg-stone-100 p-2 font-mono text-[13px]" dir="ltr">{String(text)}</pre></dd></div>
);

/** The editor for one challenge (C-EDU-112). Code runs in a worker in this browser, with no network, and never on EDUCOM's servers. */
export function Workspace({ id, language, functionName, startCode, resetCode, cases, explanation }: {
  id: string; language: "python" | "javascript"; functionName: string; startCode: string; resetCode: string; cases: OpenCase[]; explanation: string | null;
}) {
  const t = useT();
  const python = language === "python";
  const [code, setCode] = useState(startCode);
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<Run>();
  const [answer, setAnswer] = useState<Verdict>();
  // How much of Python has arrived, from 0 to 1. Undefined when nothing is on its way.
  const [arrived, setArrived] = useState<number>();
  const [firstTime, setFirstTime] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const show = python ? pythonText : json;
  const program = python && !functionName;
  const same = program ? sameOutput : sameValue;
  const indent = python ? "    " : "  ";
  const verdict = answer?.verdict;

  useEffect(() => { if (python) pythonIsHere().then((here) => (here ? warmPython() : setFirstTime(true))); }, [python]);

  // Code that fills the memory can take the whole tab down with it. What was typed is kept until the run ends, and put back after a crash.
  const kept = `practice-${id}`;
  useEffect(() => {
    const lost = sessionStorage.getItem(kept);
    if (lost === null) return;
    sessionStorage.removeItem(kept);
    Promise.resolve().then(() => {
      setCode(lost);
      setAnswer({ error: t("Your last run stopped this page, most often by filling the memory. Your code is back. Look for a list that grows too big.") });
    });
  }, [kept, t]);

  // The runner's own fixed messages, in the person's language. What Python or JavaScript itself says stays as it is.
  const say = (m: string) => ({
    "Your code ran for 5 seconds without finishing. Look for a loop that never ends.": t("Your code ran for 5 seconds without finishing. Look for a loop that never ends."),
    "Python didn't finish downloading. Check your connection, then press Run again. Your code is still here.": t("Python didn't finish downloading. Check your connection, then press Run again. Your code is still here."),
    "This browser couldn't start Python. Update it, or open this page in a newer Chrome, Edge, Firefox or Safari.": t("This browser couldn't start Python. Update it, or open this page in a newer Chrome, Edge, Firefox or Safari."),
  } as Record<string, string>)[m] ?? m;

  const go = async (send: boolean) => {
    sessionStorage.setItem(kept, code);
    setBusy(true);
    setAnswer(undefined);
    try {
      const inputs = cases.map((c) => c.args);
      const result = python ? await runPython(code, functionName, inputs, setArrived) : await runCode(code, functionName, inputs);
      setArrived(undefined);
      if (python) pythonIsHere().then((here) => setFirstTime(!here));
      setRun(result);
      if (send && !result.problem) setAnswer(await sendCode(id, code, (result.outputs ?? []).map(({ value, error }) => ({ value, error }))));
    } catch {
      setAnswer({ error: t("We couldn't reach EDUCOM just now. Your code is still here, so try again in a moment.") });
    } finally {
      sessionStorage.removeItem(kept);
      setArrived(undefined);
      setBusy(false);
    }
  };

  /** Types text at the cursor at once, so fast typing never lands in the wrong place, and Undo still works. */
  const type = (text: string) => {
    const box = editor.current!;
    box.focus();
    if (document.execCommand("insertText", false, text)) return;
    box.setRangeText(text, box.selectionStart, box.selectionEnd, "end");
    setCode(box.value);
  };
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") { e.currentTarget.dataset.leave = "1"; return; }
    if (e.currentTarget.dataset.leave) { delete e.currentTarget.dataset.leave; return; }
    if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); type(indent); }
    else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      // Spaces are hard to type on a phone, and in Python they carry meaning.
      e.preventDefault();
      const line = code.slice(0, e.currentTarget.selectionStart).split("\n").pop()!;
      type("\n" + line.match(/^ */)![0] + ((python ? /:\s*(#.*)?$/ : /[{([]\s*$/).test(line) ? indent : ""));
    }
  };
  const bad = "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700", good = "rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700";

  return (
    <section className="card space-y-4" aria-label={t("Your code")}>
      <div>
        <label className="label" htmlFor="code">{python ? t("Your Python code") : t("Your JavaScript code")}</label>
        <textarea id="code" ref={editor} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKey} rows={14} spellCheck={false} autoCapitalize="off" autoCorrect="off" dir="ltr" className="input font-mono leading-relaxed" data-testid="code" />
        <p className="muted mt-1 hidden text-xs md:block">{t("Tab adds spaces. Press Escape, then Tab, to move on.")}</p>
      </div>
      {python && firstTime && arrived === undefined && <p className="muted text-xs">{fill(t("Your first run downloads Python, about %s MB. After that it stays on this device."), PYTHON_MEGABYTES)}</p>}
      {arrived !== undefined && (
        <div className="space-y-1"><p className="muted text-xs">{arrived < 1 ? fill(t("Getting Python, %s%. You can keep writing while it comes."), Math.floor(arrived * 100)) : t("Starting Python…")}</p>
          <progress className="h-2 w-full" max={100} value={Math.floor(arrived * 100)} aria-label={t("Getting Python")} /></div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => go(false)} disabled={busy} className="btn-secondary">{t("Run")}</button>
        <button type="button" onClick={() => go(true)} disabled={busy} className="btn">{busy ? t("Working…") : t("Check my answer")}</button>
        <button type="button" onClick={() => type(indent)} className="btn-secondary">{t("Indent")}</button>
        <button type="button" onClick={() => { if (window.confirm(t("Clear your code and start again?"))) { setCode(resetCode); setRun(undefined); setAnswer(undefined); } }} disabled={busy} className="btn-secondary">{t("Start again")}</button>
      </div>

      <div aria-live="polite" className="space-y-3" data-testid="verdict">
        {answer?.error && <p className={bad}>{answer.error}</p>}
        {verdict?.correct && <p className={good}>{verdict.already ? t("Correct again. You already have the points for this one.") : verdict.points ? fill(t("Correct. You earned %s points."), verdict.points) : t("Correct.")}</p>}
        {verdict && !verdict.correct && <p className={bad}>{t("Not yet. Look at the first check that failed.")}</p>}
        {(verdict?.explanation ?? explanation) && <p className="rounded-lg border border-stone-200 p-3 text-sm">{verdict?.explanation ?? explanation}</p>}
        {run?.problem && <p className={`${bad} font-mono`}>{say(run.problem)}</p>}
        {run && run.logs.length > 0 && <Lines name={t("What your code printed")} text={run.logs.join("\n")} />}
      </div>

      <ol className="space-y-2">
        {cases.map((c, i) => {
          const out = run?.outputs?.[i];
          // A hidden check is judged by the server only, once the answer is sent.
          const passed = verdict?.cases[i]?.passed ?? (out && !c.hidden ? !out.error && same(out.value, c.expected) : undefined);
          const hint = program && out && !out.error && !c.hidden && !passed ? closeHint(out.value, c.expected) : null;
          return (
            <li key={i} className="rounded-lg border border-stone-200 p-3 text-sm">
              <p className="flex justify-between gap-3"><span>{fill(t("Check %s"), i + 1)}{c.hidden ? ` · ${t("hidden")}` : ""}</span>
                <span className={passed === undefined ? "text-stone-500" : passed ? "font-semibold text-brand-700" : "font-semibold text-red-700"}>{passed === undefined ? t("Not checked") : passed ? t("Passed") : t("Failed")}</span></p>
              {!c.hidden && (
                <dl className="mt-2 space-y-2">
                  {program ? c.args[0] !== "" && <Lines name={t("Input")} text={c.args[0]} /> : <Lines name={t("Called with")} text={`${functionName}(${c.args.map(show).join(", ")})`} />}
                  <Lines name={program ? t("Should print") : t("Should give")} text={program ? c.expected : show(c.expected)} />
                  {out && !out.error && <Lines name={program ? t("Yours printed") : t("Yours gave")} text={program ? out.shown || t("Nothing") : out.shown ?? show(out.value)} />}
                  {out?.error && <div><dt className="text-xs text-stone-500">{t("What went wrong")}</dt><dd className="mt-1 break-words font-mono text-[13px] text-red-700" dir="ltr">{out.error}</dd></div>}
                  {hint && <dd className="text-xs">{hint === "case" ? t("Very close. Only capital letters or spaces are different.") : t("Very close. The numbers are right, but check how many decimal places to print.")}</dd>}
                </dl>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
