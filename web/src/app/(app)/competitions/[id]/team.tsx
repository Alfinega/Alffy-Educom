"use client";
import { useRef, useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import type { EntryStatus } from "@/lib/competition-rules";
import { useT } from "@/lib/i18n-client";
import { addToTeam, changeTeam } from "../actions";

export type TeamRow = { id: string; name: string; className: string; category: string; stage: string; status: EntryStatus; result: string; feeReceived: boolean | null; mayRemove: boolean };

const useStatus = () => { const t = useT(); return { in: t("Taking part"), out: t("Didn't go through"), withdrawn: t("Withdrew") } satisfies Record<EntryStatus, string>; };

/** The team, with one form that changes every ticked learner. A teacher who doesn't run it can only take out those they added. */
export function Team({ id, rows, stages, categories, manage, fee }: { id: string; rows: TeamRow[]; stages: string[]; categories: string[]; manage: boolean; fee: boolean }) {
  const t = useT(), status = useStatus();
  const [what, setWhat] = useState("");
  const box = useRef<HTMLTableSectionElement>(null);
  const act = manage || rows.some((r) => r.mayRemove);
  const all = (on: boolean) => box.current?.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach((x) => { x.checked = on; });
  return (
    <ActionForm action={changeTeam} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {act && (
        <div className="card flex flex-wrap items-end gap-3">
          <div className="min-w-56"><label className="label" htmlFor="what">{t("For the ticked learners")}</label>
            <select id="what" name="what" className="input" required value={what} onChange={(e) => setWhat(e.target.value)}>
              <option value="">{t("Choose…")}</option>
              {manage && <>
                <optgroup label={t("Stage reached")}>{stages.map((x, i) => <option key={i} value={`stage:${i}`}>{x}</option>)}</optgroup>
                <optgroup label={t("Status")}>{(["in", "out", "withdrawn"] as const).map((x) => <option key={x} value={`status:${x}`}>{status[x]}</option>)}</optgroup>
                <option value="result">{t("Write a result")}</option>
                {categories.length > 1 && <optgroup label={t("Category")}>{categories.map((x) => <option key={x} value={`category:${x}`}>{x}</option>)}</optgroup>}
                {fee && <optgroup label={t("Fee")}><option value="fee:1">{t("Fee received")}</option><option value="fee:0">{t("Fee not received")}</option></optgroup>}
              </>}
              <option value="remove">{t("Take off the list")}</option>
            </select></div>
          {what === "result" && <div className="min-w-56 grow"><label className="label" htmlFor="result">{t("Result")}</label><input id="result" name="result" className="input" maxLength={200} placeholder={t("Second place, silver medal")} /></div>}
          <Submit className={what === "remove" ? "btn-secondary" : "btn"}>{t("Apply")}</Submit>
        </div>
      )}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr>{act && <th><input type="checkbox" aria-label={t("Tick all")} onChange={(e) => all(e.target.checked)} /></th>}<th>{t("Learner")}</th><th>{t("Class")}</th>{categories.length > 0 && <th>{t("Category")}</th>}<th>{t("Stage reached")}</th><th>{t("Status")}</th><th>{t("Result")}</th>{manage && fee && <th>{t("Fee")}</th>}</tr></thead>
          <tbody ref={box}>
            {rows.map((r) => (
              <tr key={r.id}>
                {act && <td>{r.mayRemove && <input type="checkbox" name="entry" value={r.id} aria-label={r.name} />}</td>}
                <td>{r.name}</td><td className="text-sm">{r.className}</td>{categories.length > 0 && <td className="text-sm">{r.category}</td>}<td className="text-sm">{r.stage}</td>
                <td><span className="badge">{status[r.status]}</span></td><td className="text-sm">{r.result}</td>{manage && fee && <td className="text-sm">{r.feeReceived ? t("Received") : t("Not yet")}</td>}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="py-8 text-center text-stone-500">{t("No learners yet.")}</td></tr>}
          </tbody>
        </table>
      </div>
    </ActionForm>
  );
}

export function AddLearners({ id, learners, categories }: { id: string; learners: { id: string; name: string; taken: boolean }[]; categories: string[] }) {
  const t = useT();
  if (!learners.length) return <p className="muted">{t("No learners in this class this year.")}</p>;
  return (
    <ActionForm action={addToTeam} resetOnSuccess className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {categories.length > 1 && <div className="max-w-xs"><label className="label" htmlFor="category">{t("Category")}</label><select id="category" name="category" className="input" required defaultValue=""><option value="" disabled>{t("Choose…")}</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>}
      <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
        {learners.map((x) => <li key={x.id}><label className={`flex items-center gap-2 text-sm ${x.taken ? "text-stone-400" : ""}`}><input type="checkbox" name="student" value={x.id} disabled={x.taken} /> {x.name}{x.taken && ` (${t("in the team")})`}</label></li>)}
      </ul>
      <Submit>{t("Add to the team")}</Submit>
    </ActionForm>
  );
}
