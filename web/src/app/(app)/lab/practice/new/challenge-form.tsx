"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { DIFFICULTIES, DIFFICULTY_LABEL, MAX_CASES, POINTS } from "@/lib/practice-rules";
import { useT } from "@/lib/i18n-client";
import { addChallenge } from "../actions";

const fill = (line: string, ...v: (string | number)[]) => v.reduce<string>((a, x) => a.replace("%s", String(x)), line);

/** A teacher's own challenge: a Python program, or a function in either language, with 2 to 10 checks. */
export function ChallengeForm() {
  const t = useT();
  const [kind, setKind] = useState<"program" | "python" | "javascript">("program");
  const [n, setN] = useState(3);
  const program = kind === "program";
  const level = { easy: t("Easy"), medium: t("Medium"), hard: t("Hard") };
  return (
    <ActionForm action={addChallenge} className="card space-y-4">
      <input type="hidden" name="language" value={kind === "javascript" ? "javascript" : "python"} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label" htmlFor="title">{t("Title")}</label><input id="title" name="title" className="input" required maxLength={80} /></div>
        <div><label className="label" htmlFor="kind">{t("What students write")}</label>
          <select id="kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="program">{t("A Python program that reads and prints")}</option><option value="python">{t("A Python function")}</option><option value="javascript">{t("A JavaScript function")}</option></select></div>
        <div><label className="label" htmlFor="difficulty">{t("Difficulty")}</label><select id="difficulty" name="difficulty" className="input">{DIFFICULTIES.map((d) => <option key={d} value={d}>{level[d] ?? DIFFICULTY_LABEL[d]} · {fill(t("%s points"), POINTS[d])}</option>)}</select></div>
      </div>
      <div><label className="label" htmlFor="prompt">{t("The task")}</label><textarea id="prompt" name="prompt" className="input min-h-32" required maxLength={4000} placeholder={program ? t("Read two whole numbers, each on its own line. Print their sum.") : t("Write total(a, b). Return the sum of the two numbers.")} /></div>
      {!program && <div className="max-w-xs"><label className="label" htmlFor="functionName">{t("Function name")}</label><input id="functionName" name="functionName" className="input font-mono" required placeholder="total" pattern="[A-Za-z_][A-Za-z0-9_]*" /></div>}
      <div><label className="label" htmlFor="starterCode">{t("Starting code (optional)")}</label><textarea id="starterCode" name="starterCode" className="input min-h-24 font-mono" dir="ltr" spellCheck={false} /></div>
      <fieldset className="space-y-3">
        <legend className="h2">{t("Checks")}</legend>
        <p className="muted text-xs">{program ? t("For each check, type what the program reads and exactly what it should print.") : t("For each check, type the values as in code, such as 3, \"Aisha\" or [1, 2], and the answer the function should give back.")} {t("Hide some, so students can't write code for the open ones only.")}</p>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="grid gap-2 rounded-lg border border-stone-200 p-3 sm:grid-cols-[1fr_1fr_auto]">
            <div><label className="label" htmlFor={`in${i}`}>{fill(t("Check %s"), i + 1)}: {program ? t("Input") : t("Called with")}</label><textarea id={`in${i}`} name={`case.${i}.input`} rows={2} className="input font-mono" dir="ltr" /></div>
            <div><label className="label" htmlFor={`out${i}`}>{program ? t("Should print") : t("Should give")}</label><textarea id={`out${i}`} name={`case.${i}.answer`} rows={2} className="input font-mono" dir="ltr" /></div>
            <label className="flex items-center gap-2 text-sm sm:pt-5"><input type="checkbox" name={`case.${i}.hidden`} defaultChecked={i > 0} /> {t("hidden")}</label>
          </div>
        ))}
        {n < MAX_CASES && <button type="button" className="btn-secondary btn-sm" onClick={() => setN(n + 1)}>{t("Add a check")}</button>}
      </fieldset>
      <div><label className="label" htmlFor="explanation">{t("Explanation shown after solving (optional)")}</label><textarea id="explanation" name="explanation" className="input" maxLength={2000} /></div>
      <Submit>{t("Save the challenge")}</Submit>
    </ActionForm>
  );
}
