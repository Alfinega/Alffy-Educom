"use client";
import { useCallback, useState } from "react";
import { SimPlayer } from "@/components/sim-player";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import type { Sim } from "@/lib/sims";
import { answerSimActivity } from "../../../actions";

/** A student's view: the simulation with the teacher's settings, and their answer (the settings they ended on go with it). */
export function ActivityAnswer({ id, sim, initial, answer, open }: { id: string; sim: Sim; initial: Record<string, number>; answer: string; open: boolean }) {
  const [params, setParams] = useState<Record<string, number>>(initial);
  const onParams = useCallback((p: Record<string, number>) => setParams(p), []);
  return (
    <div className="space-y-4">
      <SimPlayer sim={sim} initial={initial} onParams={onParams} />
      {open ? (
        <ActionForm action={answerSimActivity} className="card space-y-2">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="params" value={JSON.stringify(params)} />
          <label className="label" htmlFor="ans">Your answer</label>
          <textarea id="ans" name="answer" rows={4} defaultValue={answer} className="input" maxLength={2000} />
          <FormFieldError name="answer" />
          <Submit>{answer ? "Update answer" : "Send answer"}</Submit>
        </ActionForm>
      ) : <p className="muted text-sm">This activity is closed or past its due date.</p>}
    </div>
  );
}
