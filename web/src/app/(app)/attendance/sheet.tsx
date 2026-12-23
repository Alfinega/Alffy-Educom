"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { saveAttendance } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type Row = { studentId: string; name: string; studentNo: string; status: string | null; note: string | null; pct: number | null };
const OPTS = [["present", "Present"], ["late", "Late"], ["absent", "Absent"], ["excused", "Excused"]] as const;

export function AttendanceSheet({ streamId, date, rows, readOnly }: { streamId: string; date: string; rows: Row[]; readOnly: boolean }) {
  const t = useT();
  const [marks, setMarks] = useState<Record<string, string>>(Object.fromEntries(rows.map((r) => [r.studentId, r.status ?? ""])));
  const unmarked = rows.filter((r) => !marks[r.studentId]).length;
  return (
    <ActionForm action={saveAttendance} className="card space-y-3">
      <input type="hidden" name="streamId" value={streamId} />
      <input type="hidden" name="date" value={date} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="muted">{unmarked ? fill(t("%s not marked yet"), unmarked) : t("Everyone is marked")}</p>
        {!readOnly && (
          <button type="button" className="btn-secondary btn-sm" onClick={() => setMarks(Object.fromEntries(rows.map((r) => [r.studentId, marks[r.studentId] || "present"])))}>
            {t("Mark all present")}
          </button>
        )}
      </div>
      <table className="table">
        <thead><tr><th>{t("Student")}</th><th>{t("Status")}</th><th>{t("Note")}</th><th className="text-right">{t("Term attendance")}</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.studentId}>
              <td><div className="font-medium">{r.name}</div><div className="text-xs text-stone-500">{r.studentNo}</div>
                <input type="hidden" name={`rows.${i}.studentId`} value={r.studentId} /></td>
              <td>
                <div className="flex flex-wrap gap-1">
                  {OPTS.map(([v, label]) => (
                    <label key={v} className={`cursor-pointer rounded-md border px-2 py-1 text-xs ${marks[r.studentId] === v ? (v === "absent" ? "border-red-400 bg-red-50 text-red-700" : v === "late" ? "border-amber-400 bg-amber-50 text-amber-800" : "border-brand-500 bg-brand-50 text-brand-700") : "border-stone-200"}`}>
                      <input type="radio" className="sr-only" name={`rows.${i}.status`} value={v} checked={marks[r.studentId] === v} disabled={readOnly}
                        onChange={() => setMarks({ ...marks, [r.studentId]: v })} required />
                      {t(label)}
                    </label>
                  ))}
                </div>
              </td>
              <td><input name={`rows.${i}.note`} defaultValue={r.note ?? ""} className="input py-1 text-xs" placeholder={t("Optional")} disabled={readOnly} /></td>
              <td className="text-right">{r.pct == null ? "—" : `${r.pct}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!readOnly && <Submit>{t("Save attendance")}</Submit>}
    </ActionForm>
  );
}
