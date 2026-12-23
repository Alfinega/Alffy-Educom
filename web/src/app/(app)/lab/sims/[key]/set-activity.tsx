"use client";
import { useCallback, useState } from "react";
import { SimPlayer } from "@/components/sim-player";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import type { Sim } from "@/lib/sims";
import { setSimActivity } from "../../actions";
import { useT } from "@/lib/i18n-client";

/** The simulation, and for teachers a form that sets it for a class with the settings now on screen. */
export function SimWithActivity({ sim, picks }: { sim: Sim; picks: { value: string; label: string }[] }) {
  const t = useT();
  const [params, setParams] = useState<Record<string, number>>({});
  const onParams = useCallback((p: Record<string, number>) => setParams(p), []);
  return (
    <div className="space-y-6">
      <SimPlayer sim={sim} onParams={onParams} />
      {picks.length > 0 && (
        <ActionForm action={setSimActivity} className="card grid gap-3 sm:grid-cols-3">
          <h2 className="h2 sm:col-span-3">{t("Set this for a class")}</h2>
          <p className="muted text-sm sm:col-span-3">{t("Students open it with the settings now on screen and answer your question in words.")}</p>
          <input type="hidden" name="simKey" value={sim.key} />
          <input type="hidden" name="params" value={JSON.stringify(params)} />
          <div><label className="label" htmlFor="a-pick">{t("Class and subject")}</label><select id="a-pick" name="pick" className="input">{picks.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select><FormFieldError name="pick" /></div>
          <div><label className="label" htmlFor="a-due">{t("Due (optional)")}</label><input id="a-due" type="date" name="dueOn" className="input" /><FormFieldError name="dueOn" /></div>
          <div className="sm:col-span-3"><label className="label" htmlFor="a-ins">{t("What should students find out?")}</label><textarea id="a-ins" name="instructions" rows={3} className="input" placeholder={t("Double the length. What happens to the period? Explain using T = 2π√(L/g).")} /><FormFieldError name="instructions" /></div>
          <div className="sm:col-span-3"><Submit>{t("Set activity")}</Submit></div>
        </ActionForm>
      )}
    </div>
  );
}
