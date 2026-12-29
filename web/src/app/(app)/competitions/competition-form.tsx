"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { MAX_STAGES, type Stage } from "@/lib/competition-rules";
import { useT } from "@/lib/i18n-client";
import { saveCompetition } from "./actions";

type Values = { id: string; name: string; organiser: string; details: string; stages: Stage[]; categories: string[]; fee: number };

/** A new competition, or changes to one: what it is, its stages with dates, categories and the fee each learner pays. */
export function CompetitionForm({ value, currency }: { value?: Values; currency: string }) {
  const t = useT();
  const [n, setN] = useState(value?.stages.length ?? 1);
  return (
    <ActionForm action={saveCompetition} className="card space-y-4">
      {value && <input type="hidden" name="id" value={value.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">{t("Name of the competition")}</label><input id="name" name="name" className="input" required maxLength={120} defaultValue={value?.name} /></div>
        <div><label className="label" htmlFor="organiser">{t("Who organises it (optional)")}</label><input id="organiser" name="organiser" className="input" maxLength={120} defaultValue={value?.organiser} /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="details">{t("Details (optional)")}</label><textarea id="details" name="details" className="input min-h-28" maxLength={4000} defaultValue={value?.details} placeholder={t("What learners do, where it happens, what to bring.")} /></div>
      </div>
      <fieldset className="space-y-3">
        <legend className="h2">{t("Stages")}</legend>
        <p className="muted text-xs">{t("Write them in order, such as school round, regionals and finals. For a single day, one stage is enough.")}</p>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="grid gap-2 rounded-lg border border-stone-200 p-3 sm:grid-cols-[2fr_1fr_1fr]">
            <div><label className="label" htmlFor={`s${i}`}>{t("Stage")} {i + 1}</label><input id={`s${i}`} name={`stage.${i}.name`} className="input" maxLength={60} defaultValue={value?.stages[i]?.name} required={i === 0} /></div>
            <div><label className="label" htmlFor={`f${i}`}>{t("First day")}</label><input id={`f${i}`} name={`stage.${i}.from`} type="date" className="input" defaultValue={value?.stages[i]?.startsOn} required={i === 0} /></div>
            <div><label className="label" htmlFor={`l${i}`}>{t("Last day")}</label><input id={`l${i}`} name={`stage.${i}.to`} type="date" className="input" defaultValue={value?.stages[i]?.endsOn} /></div>
          </div>
        ))}
        {n < MAX_STAGES && <button type="button" className="btn-secondary btn-sm" onClick={() => setN(n + 1)}>{t("Add a stage")}</button>}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="categories">{t("Categories (optional), one on each line")}</label><textarea id="categories" name="categories" className="input" rows={3} defaultValue={value?.categories.join("\n")} /></div>
        <div><label className="label" htmlFor="fee">{t("Fee for each learner (optional)")} ({currency})</label><input id="fee" name="fee" inputMode="numeric" className="input" defaultValue={value?.fee || ""} />
          <p className="muted text-xs">{t("Only a note, so families know. No money moves here.")}</p></div>
      </div>
      <Submit>{value ? t("Save the changes") : t("Add the competition")}</Submit>
    </ActionForm>
  );
}
