"use client";
import { Fragment, startTransition, useActionState, useState } from "react";
import type { SchoolSettings } from "@/db/schema";
import { weightedTotal, gradeFor } from "@/lib/grading";
import { ActionForm, Submit } from "@/components/action-form";
import { saveScores, publishSheet, correctGrade, readMarksFile, type MarksFileState } from "./actions";
import { courseworkFrom, type ClassTest } from "@/lib/class-tests";
import { TestsCard } from "./tests";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";
import { valueLabel } from "@/lib/i18n-format";

type Row = { studentId: string; name: string; studentNo: string; assessmentId: string | null; coursework: string; exam: string; tests: Record<string, string>; total: string | null; grade: string | null; status: "draft" | "submitted" | "published" | null };

export function GradeSheet({ ids, title, rows, tests, copyFrom, settings, approver, readOnly }: {
  ids: { termId: string; streamId: string; subjectId: string }; title: string; rows: Row[]; tests: ClassTest[]; copyFrom: { id: string; label: string }[];
  settings: SchoolSettings["grading"]; approver: boolean; readOnly: boolean;
}) {
  const t = useT();
  const [vals, setVals] = useState(() => Object.fromEntries(rows.map((r) => [r.studentId, { cw: r.coursework, ex: r.exam, tests: r.tests }])));
  const [correcting, setCorrecting] = useState<string | null>(null);
  const locked = (r: Row) => readOnly || r.status === "published" || (r.status === "submitted" && settings.lockAfterSubmit && !approver);
  const fixed = readOnly || rows.some((r) => r.status === "submitted" || r.status === "published");
  const submitted = rows.filter((r) => r.status === "submitted").length;
  const n = (v: string) => (v === "" ? null : Number(v));
  // With tests on the sheet, coursework is worked out from them. A learner who came with a mark and has no tests keeps it.
  const cwOf = (r: Row) => {
    if (!tests.length) return n(vals[r.studentId].cw);
    const marks = Object.fromEntries(Object.entries(vals[r.studentId].tests).map(([k, v]) => [k, n(v)]));
    return Object.values(marks).some((v) => v != null) || Object.keys(r.tests).length ? courseworkFrom(tests, marks) : n(r.coursework);
  };
  const unsaved = rows.some((r) => { const v = vals[r.studentId]; return !locked(r) && ((!tests.length && n(v.cw) !== n(r.coursework)) || n(v.ex) !== n(r.exam) || tests.some((x) => n(v.tests[x.id] ?? "") !== n(r.tests[x.id] ?? ""))); });
  const boxes = [...tests.map((x) => ({ key: x.id, label: x.name, max: x.maxMark })), ...(tests.length ? [] : [{ key: "cw", label: t("Coursework"), max: 100 }]), { key: "ex", label: t("Exam"), max: 100 }];
  const boxOf = (r: Row, k: string) => { const v = vals[r.studentId]; return k === "cw" ? v.cw : k === "ex" ? v.ex : v.tests[k] ?? ""; };
  const setBox = (id: string, k: string, x: string) => setVals((s) => ({ ...s, [id]: k === "cw" || k === "ex" ? { ...s[id], [k]: x } : { ...s[id], tests: { ...s[id].tests, [k]: x } } }));
  // Marks read from an Excel file go into the boxes, never over a locked row. Saving stays a separate step.
  const [filled, setFilled] = useState<{ put: number; locked: number } | null>(null);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const putIn = (marks: NonNullable<NonNullable<MarksFileState>["marks"]>) => {
    const open = new Map(rows.filter((r) => !locked(r)).map((r) => [r.studentId, r]));
    const take = marks.filter((m) => open.has(m.studentId));
    setVals((s) => ({ ...s, ...Object.fromEntries(take.map((m) => [m.studentId, { cw: m.marks.coursework == null ? s[m.studentId].cw : String(m.marks.coursework), ex: m.marks.exam == null ? s[m.studentId].ex : String(m.marks.exam), tests: { ...s[m.studentId].tests, ...Object.fromEntries(tests.filter((x) => m.marks[x.id] != null).map((x) => [x.id, String(m.marks[x.id])])) } }])) }));
    setTouched(new Set(take.map((m) => m.studentId)));
    setFilled({ put: take.length, locked: marks.length - take.length });
  };

  return (
    <div className="space-y-4">
      {!readOnly && rows.length > 0 && <MarksFile ids={ids} onMarks={putIn} filled={filled} />}
      {(tests.length > 0 || !fixed) && rows.length > 0 && <TestsCard ids={ids} tests={tests} copyFrom={copyFrom} typed={rows.some((r) => r.coursework !== "")} unsaved={unsaved} fixed={fixed} closed={readOnly} />}
      <ActionForm action={saveScores} className="card p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
          <h2 className="h2">{title}</h2>
          <div className="flex gap-2 text-xs">
            {(["draft", "submitted", "published"] as const).map((st) => <span key={st} className="badge">{rows.filter((r) => r.status === st).length} {st}</span>)}
          </div>
        </div>
        {Object.entries({ ...ids, sheetTests: tests.map((x) => x.id).join() }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <div className="overflow-x-auto">
          <table className="table mt-3">
            <thead><tr><th>{t("Student")}</th>{tests.map((x) => <th key={x.id} className="w-28">{x.name} /{x.maxMark}</th>)}<th className="w-28">{t("Coursework /100")}</th><th className="w-28">{t("Exam /100")}</th><th>{t("Total")}</th><th>{t("Grade")}</th><th>{t("Status")}</th><th /></tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const v = vals[r.studentId], cw = cwOf(r);
                const total = locked(r) ? (r.total == null ? null : Number(r.total)) : weightedTotal(cw, n(v.ex), settings.courseworkWeight);
                const g = gradeFor(total, settings.scale);
                return (
                  <tr key={r.studentId} className={touched.has(r.studentId) ? "bg-brand-50" : total != null && total < settings.passMark ? "bg-red-50/50" : ""}>
                    <td><div className="font-medium">{r.name}</div><div className="font-mono text-xs text-stone-500">{r.studentNo}</div></td>
                    {boxes.map((b) => (
                      <Fragment key={b.key}>
                        {b.key === "ex" && tests.length > 0 && <td className="tabular-nums">{(locked(r) ? n(r.coursework) : cw) ?? "–"}</td>}
                        <td>
                          {locked(r) ? (b.key === "cw" ? r.coursework : b.key === "ex" ? r.exam : r.tests[b.key]) || "–" : (
                            <input type="number" min={0} max={b.max} step="any" className="input min-w-20 py-1" aria-label={fill(t("%s for %s"), b.label, r.name)}
                              name={`rows.${i}.${b.key === "cw" ? "coursework" : b.key === "ex" ? "exam" : `tests.${b.key}`}`} value={boxOf(r, b.key)}
                              onChange={(e) => setBox(r.studentId, b.key, e.target.value)} />
                          )}
                        </td>
                      </Fragment>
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
              {!rows.length && <tr><td colSpan={7 + tests.length} className="py-6 text-center text-stone-500">{t("No students enrolled in this class.")}</td></tr>}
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
            <div className="flex flex-wrap gap-3">
              {tests.length > 0 && Object.keys(r.tests).length > 0
                ? tests.map((x) => <div key={x.id}><label className="label" htmlFor={`fix-${x.id}`}>{x.name} /{x.maxMark}</label><input id={`fix-${x.id}`} name={`tests.${x.id}`} type="number" min={0} max={x.maxMark} step="any" defaultValue={r.tests[x.id] ?? ""} className="input w-28" /></div>)
                : <div><label className="label">{t("Coursework")}</label><input name="coursework" type="number" min={0} max={100} step="any" defaultValue={r.coursework} className="input w-28" /></div>}
              <div><label className="label">{t("Exam")}</label><input name="exam" type="number" min={0} max={100} step="any" defaultValue={r.exam} className="input w-28" /></div>
            </div>
            <div><label className="label">{t("Reason (required)")}</label><textarea name="reason" className="input" required minLength={10} /></div>
            <div className="flex gap-2"><Submit>{t("Save correction")}</Submit><button type="button" className="btn-secondary" onClick={() => setCorrecting(null)}>{t("Cancel")}</button></div>
          </ActionForm>
        );
      })()}
    </div>
  );
}

/** Download the class's sheet, fill it in Excel, bring it back (C-EDU-121). The marks land in the boxes below, unsaved. */
function MarksFile({ ids, onMarks, filled }: { ids: { termId: string; streamId: string; subjectId: string }; onMarks: (m: NonNullable<NonNullable<MarksFileState>["marks"]>) => void; filled: { put: number; locked: number } | null }) {
  const t = useT();
  const [state, run, pending] = useActionState<MarksFileState, FormData>(async (prev, fd) => {
    const r = await readMarksFile(prev, fd);
    if (r?.marks?.length) onMarks(r.marks);
    return r;
  }, null);
  const left = state?.notInSheet ?? [];
  return (
    <details className="card" open={!!state}>
      <summary className="cursor-pointer font-medium">{t("Marks from Excel")}</summary>
      <form className="mt-3 space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => run(fd)); }}>
        {Object.entries(ids).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <p className="muted">{t("Download this class's sheet, type the marks in Excel, then choose the file here. Learners are matched by admission number, and a blank box leaves the mark as it is.")}</p>
        <div className="flex flex-wrap items-end gap-3">
          <a className="btn-secondary" href={`/api/grading/sheet?term=${ids.termId}&stream=${ids.streamId}&subject=${ids.subjectId}`} download>{t("Download this class's sheet")}</a>
          <div><label className="label" htmlFor="marks-file">{t("Excel file (.xlsx)")}</label>
            <input id="marks-file" name="file" type="file" required accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="input" /></div>
          <button className="btn-secondary" disabled={pending}>{pending ? t("Working…") : t("Read the file")}</button>
        </div>
      </form>
      {state?.error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {!!state?.problems?.length && (
        <div role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p className="font-medium">{t("No marks were taken. Fix these rows in Excel, save, and choose the file again:")}</p>
          <ul className="list-disc ps-5">{state.problems.map((p, i) => <li key={i}>{t("Row")}{" "}{p.line}: {p.message}</li>)}</ul>
        </div>
      )}
      {!!state?.marks?.length && filled && (
        <div role="status" className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">
          <p className="font-medium">{fill(t("Marks for %s learners are in the sheet below. Check them, then save or submit. Nothing is saved yet."), filled.put)}</p>
          {filled.locked > 0 && <p>{fill(t("%s learners were left out, because their marks are already submitted or published."), filled.locked)}</p>}
          {left.length > 0 && <p>{t("Not in the file:")} {left.slice(0, 10).join(", ")}{left.length > 10 ? "…" : ""}</p>}
        </div>
      )}
    </details>
  );
}
