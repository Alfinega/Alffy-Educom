"use client";
import { useState } from "react";
import type { SchoolSettings } from "@/db/schema";
import { weightedTotal, gradeFor } from "@/lib/grading";
import { ActionForm, Submit } from "@/components/action-form";
import { saveScores, publishSheet, correctGrade } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";
import { valueLabel } from "@/lib/i18n-format";

type Row = { studentId: string; name: string; studentNo: string; assessmentId: string | null; coursework: string; exam: string; total: string | null; grade: string | null; status: "draft" | "submitted" | "published" | null };

export function GradeSheet({ ids, title, rows, settings, approver, readOnly }: {
  ids: { termId: string; streamId: string; subjectId: string }; title: string; rows: Row[];
  settings: SchoolSettings["grading"]; approver: boolean; readOnly: boolean;
}) {
  const t = useT();
  const [vals, setVals] = useState(() => Object.fromEntries(rows.map((r) => [r.studentId, { cw: r.coursework, ex: r.exam }])));
  const [correcting, setCorrecting] = useState<string | null>(null);
  const locked = (r: Row) => readOnly || r.status === "published" || (r.status === "submitted" && settings.lockAfterSubmit && !approver);
  const submitted = rows.filter((r) => r.status === "submitted").length;
  const n = (v: string) => (v === "" ? null : Number(v));

  return (
    <div className="space-y-4">
      <ActionForm action={saveScores} className="card p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
          <h2 className="h2">{title}</h2>
          <div className="flex gap-2 text-xs">
            {(["draft", "submitted", "published"] as const).map((st) => <span key={st} className="badge">{rows.filter((r) => r.status === st).length} {st}</span>)}
          </div>
        </div>
        {Object.entries(ids).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <div className="overflow-x-auto">
          <table className="table mt-3">
            <thead><tr><th>{t("Student")}</th><th className="w-28">{t("Coursework /100")}</th><th className="w-28">{t("Exam /100")}</th><th>{t("Total")}</th><th>{t("Grade")}</th><th>{t("Status")}</th><th /></tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const v = vals[r.studentId];
                const total = locked(r) ? (r.total == null ? null : Number(r.total)) : weightedTotal(n(v.cw), n(v.ex), settings.courseworkWeight);
                const g = gradeFor(total, settings.scale);
                return (
                  <tr key={r.studentId} className={total != null && total < settings.passMark ? "bg-red-50/50" : ""}>
                    <td><div className="font-medium">{r.name}</div><div className="font-mono text-xs text-stone-500">{r.studentNo}</div></td>
                    {(["cw", "ex"] as const).map((f) => (
                      <td key={f}>
                        {locked(r) ? (f === "cw" ? r.coursework : r.exam) || "–" : (
                          <input type="number" min={0} max={100} step="0.5" className="input py-1" aria-label={fill(t("%s for %s"), f === "cw" ? "Coursework" : "Exam", r.name)}
                            name={`rows.${i}.${f === "cw" ? "coursework" : "exam"}`} value={v[f]}
                            onChange={(e) => setVals((s) => ({ ...s, [r.studentId]: { ...s[r.studentId], [f]: e.target.value } }))} />
                        )}
                      </td>
                    ))}
                    <td className="font-medium tabular-nums">{total ?? "–"}<input type="hidden" name={`rows.${i}.studentId`} value={r.studentId} disabled={locked(r)} /></td>
                    <td>{g ? <span title={g.remark}>{g.grade}</span> : "–"}</td>
                    <td>{r.status ? <span className="badge">{t(valueLabel(r.status))}</span> : <span className="text-xs text-stone-400">{t("new")}</span>}</td>
                    <td>{r.status === "published" && approver && !readOnly && (
                      <button type="button" className="text-xs text-brand-700 underline" onClick={() => setCorrecting(r.assessmentId)}>{t("Correct")}</button>
                    )}</td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={7} className="py-6 text-center text-stone-500">{t("No students enrolled in this class.")}</td></tr>}
            </tbody>
          </table>
        </div>
        {!readOnly && rows.some((r) => !locked(r)) && (
          <div className="flex flex-wrap gap-2 px-4 pb-4 pt-3">
            <Submit className="btn-secondary" name="intent" value="save">{t("Save draft")}</Submit>
            <Submit name="intent" value="submit">{settings.publishing === "auto" ? t("Submit and publish") : t("Submit for approval")}</Submit>
          </div>
        )}
        {readOnly && <p className="px-4 pb-4 text-sm text-stone-500">{t("This academic year is closed. Results are read-only.")}</p>}
      </ActionForm>

      {approver && submitted > 0 && !readOnly && (
        <ActionForm action={publishSheet} className="card flex items-center justify-between gap-4">
          {Object.entries(ids).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <p className="text-sm">{submitted}{" "}{t("results are waiting for approval. Publishing makes them visible to students and parents.")}</p>
          <Submit>{t("Publish results")}</Submit>
        </ActionForm>
      )}

      {correcting && (() => {
        const r = rows.find((x) => x.assessmentId === correcting)!;
        return (
          <ActionForm action={correctGrade} className="card space-y-3">
            <h3 className="h2">{t("Correct")}{" "}{r.name}{t("'s published result")}</h3>
            <p className="muted">{t("The original mark (")}{r.total}, {r.grade}{t(") is kept in history, and the student and parent are notified.")}</p>
            <input type="hidden" name="assessmentId" value={r.assessmentId!} />
            <div className="flex gap-3">
              <div><label className="label">{t("Coursework")}</label><input name="coursework" type="number" min={0} max={100} step="0.5" defaultValue={r.coursework} className="input w-28" /></div>
              <div><label className="label">{t("Exam")}</label><input name="exam" type="number" min={0} max={100} step="0.5" defaultValue={r.exam} className="input w-28" /></div>
            </div>
            <div><label className="label">{t("Reason (required)")}</label><textarea name="reason" className="input" required minLength={10} /></div>
            <div className="flex gap-2"><Submit>{t("Save correction")}</Submit><button type="button" className="btn-secondary" onClick={() => setCorrecting(null)}>{t("Cancel")}</button></div>
          </ActionForm>
        );
      })()}
    </div>
  );
}
