"use client";
import { lscLabel } from "@/lib/i18n-format";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { descriptorFor, parseScore } from "@/lib/lsc-scores";
import { publishLscSheet, reopenLscSheet, saveLscSheet } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

export type SheetRow = { studentId: string; name: string; no: string; scores: Record<string, string>; genericSkills: string; remark: string; endOfYear: string };
type Topic = { id: string; title: string; competency: string };

function Cell({ name, value, label, onChange, disabled }: { name: string; value: string; label: string; onChange: (v: string) => void; disabled: boolean }) {
  const t = useT();
  const p = parseScore(value);
  const d = descriptorFor(p.score);
  return (
    <div className="min-w-20">
      <input name={name} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-label={label} inputMode="decimal"
        className={`input py-1 tabular-nums ${p.error ? "border-red-500" : ""}`} placeholder="–" />
      <div className={`mt-0.5 text-[11px] ${p.error ? "text-red-600" : "text-stone-500"}`} title={p.error}>
        {p.error ? t("Not a score") : p.score != null ? `${p.score.toFixed(1)} ${lscLabel(t, d?.label)}` : "\u00a0"}
      </div>
    </div>
  );
}

export function LscSheet({ ids, title, topics, rows, status, sheetId, approver, readOnly, lastTerm, publishingAuto }: {
  ids: { termId: string; streamId: string; subjectId: string }; title: string; topics: Topic[]; rows: SheetRow[];
  status: "draft" | "submitted" | "published" | null; sheetId: string | null; approver: boolean; readOnly: boolean; lastTerm: boolean; publishingAuto: boolean;
}) {
  const t = useT();
  const [vals, setVals] = useState(() => Object.fromEntries(rows.map((r) => [r.studentId, r])));
  const locked = readOnly || status === "published" || (status === "submitted" && !approver);
  const set = (id: string, patch: Partial<SheetRow>) => setVals((v) => ({ ...v, [id]: { ...v[id], ...patch } }));

  return (
    <div className="space-y-4">
      <ActionForm action={saveLscSheet} className="card p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
          <h2 className="h2">{title}</h2>
          <span className="badge" data-testid="sheet-status">{status ?? "not started"}</span>
        </div>
        <p className="muted px-4 pt-1 text-xs">{t("Type each topic's Activity of Integration score from 0 to 3 (like 2.4), or a mark like 7/10, which is scaled to 3. 2.5 and above is Outstanding, 1.5 to 2.4 Moderate, below 1.5 Basic.")}</p>
        {Object.entries(ids).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <div className="overflow-x-auto">
          <table className="table mt-3">
            <thead><tr>
              <th>{t("Learner")}</th>
              {topics.map((tv) => <th key={tv.id} title={tv.competency} className="normal-case">{tv.title}</th>)}
              <th className="normal-case">{t("Generic skills comment")}</th>
              <th className="normal-case">{t("Remark")}</th>
              {lastTerm && <th className="normal-case" title={t("End-of-year assessment, 0 to 3")}>{t("End of year")}</th>}
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const v = vals[r.studentId];
                return (
                  <tr key={r.studentId} data-testid="sheet-row">
                    <td><div className="font-medium">{r.name}</div><div className="font-mono text-xs text-stone-500">{r.no}</div></td>
                    {topics.map((tv) => (
                      <td key={tv.id}><Cell name={`s:${r.studentId}:${tv.id}`} value={v.scores[tv.id] ?? ""} label={fill(t("%s for %s"), tv.title, r.name)} disabled={locked}
                        onChange={(x) => set(r.studentId, { scores: { ...v.scores, [tv.id]: x } })} /></td>
                    ))}
                    <td><textarea name={`g:${r.studentId}`} value={v.genericSkills} disabled={locked} maxLength={500} aria-label={fill(t("Generic skills comment for %s"), r.name)}
                      className="input min-h-10 min-w-48 py-1 text-xs" onChange={(e) => set(r.studentId, { genericSkills: e.target.value })} /></td>
                    <td><textarea name={`r:${r.studentId}`} value={v.remark} disabled={locked} maxLength={500} aria-label={fill(t("Remark for %s"), r.name)}
                      className="input min-h-10 min-w-40 py-1 text-xs" onChange={(e) => set(r.studentId, { remark: e.target.value })} /></td>
                    {lastTerm && <td><Cell name={`e:${r.studentId}`} value={v.endOfYear} label={fill(t("End of year for %s"), r.name)} disabled={locked} onChange={(x) => set(r.studentId, { endOfYear: x })} /></td>}
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={topics.length + 4} className="py-6 text-center text-stone-500">{t("No learners take this subject in this class.")}</td></tr>}
            </tbody>
          </table>
        </div>
        {!locked && rows.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pb-4 pt-3">
            <Submit className="btn-secondary" name="intent" value="save">{t("Save draft")}</Submit>
            <Submit name="intent" value="submit">{publishingAuto ? t("Submit and publish") : t("Submit for approval")}</Submit>
          </div>
        )}
        {readOnly && <p className="px-4 pb-4 text-sm text-stone-500">{t("This academic year is closed. Scores are read-only.")}</p>}
        {!readOnly && status === "published" && <p className="px-4 pb-4 text-sm text-stone-500">{t("Published.")}{" "}{approver ? t("Reopen below to correct a score.") : t("Ask the HOD to reopen it if a score is wrong.")}</p>}
        {!readOnly && status === "submitted" && !approver && <p className="px-4 pb-4 text-sm text-stone-500">{t("Submitted. Waiting for the HOD to publish.")}</p>}
      </ActionForm>

      {approver && !readOnly && status === "submitted" && sheetId && (
        <ActionForm action={publishLscSheet} className="card flex flex-wrap items-center justify-between gap-4">
          <input type="hidden" name="id" value={sheetId} />
          <p className="text-sm">{t("These scores wait for approval. Publishing puts them on the report card for learners and parents.")}</p>
          <Submit>{t("Publish scores")}</Submit>
        </ActionForm>
      )}
      {approver && !readOnly && status && status !== "draft" && sheetId && (
        <details className="card text-sm"><summary className="cursor-pointer">{t("Reopen for correction")}</summary>
          <ActionForm action={reopenLscSheet} className="mt-3 space-y-2">
            <input type="hidden" name="sheetId" value={sheetId} />
            <label className="label" htmlFor="reopen-reason">{t("Reason (kept in the audit log)")}</label>
            <textarea id="reopen-reason" name="reason" className="input" required minLength={10} />
            <Submit className="btn-secondary">{t("Reopen")}</Submit>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
