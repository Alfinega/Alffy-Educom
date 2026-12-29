"use client";
import { startTransition, useActionState, useState } from "react";
import { importCsv, type ImportState } from "./actions";
import type { ConsentField } from "@/lib/consent-rules";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type Kind = "students" | "staff" | "applications";
const LABEL: Record<Kind, string> = { students: "Students with their guardians", staff: "Staff", applications: "Admissions applications" };

/** An Excel sheet's first worksheet as CSV text, read in the browser (the file isn't uploaded or kept). Dates become YYYY-MM-DD. */
async function xlsxToCsv(file: File): Promise<string> {
  const { readSheet } = await import("read-excel-file/browser");
  const rows = (await readSheet(file)) as unknown[][];
  const cell = (v: unknown) => {
    const s = v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\n");
}

export function ImportTool({ templates, kinds, consentLabels }: { templates: Record<Kind, string>; kinds: Kind[]; consentLabels: Record<ConsentField, string> }) {
  const t = useT();
  const [state, action, pending] = useActionState<ImportState, FormData>(importCsv, null);
  const [kind, setKind] = useState<Kind>("students");
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [csv, setCsv] = useState("");
  const go = (step: "preview" | "import", form: HTMLFormElement) => {
    const fd = new FormData(form);
    fd.set("step", step);
    startTransition(() => action(fd));
  };
  const p = state?.preview;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go("preview", e.currentTarget); }}>
      <div className="card space-y-3">
        <div className="flex flex-wrap gap-4 text-sm">
          {kinds.map((k) => (
            <label key={k} className="flex items-center gap-2"><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} /> {t(LABEL[k])}</label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="btn-secondary btn-sm cursor-pointer">{t("Choose Excel or CSV file")}
            <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setFileNote(null);
              try { setCsv(/\.xlsx$/i.test(f.name) ? await xlsxToCsv(f) : await f.text()); setFileNote(fill(t("Read %s."), f.name)); }
              catch { setFileNote(fill(t("%s couldn't be read. Save it as .xlsx or .csv and try again."), f.name)); }
              e.target.value = "";
            }} />
          </label>
          <a className="text-brand-700 underline" href={`/api/import/template?kind=${kind}`}>{t("Excel template")}</a>
          <a className="text-brand-700 underline" download={`educom-${kind}-template.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(templates[kind])}`}>{t("CSV template")}</a>
          <span className="muted">{t("Up to 1,000 rows. Only the first sheet of an Excel file is read.")}</span>
          {fileNote && <span className="text-xs text-stone-600">{fileNote}</span>}
        </div>
        <textarea name="csv" value={csv} onChange={(e) => setCsv(e.target.value)} className="input min-h-40 font-mono text-xs" placeholder={templates[kind]} aria-label={t("Rows to import")} />
        <button className="btn" disabled={pending || !csv.trim()}>{pending ? t("Checking…") : t("Check the file")}</button>
      </div>

      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{state.ok}</p>}

      {p && (
        <div className="card space-y-3">
          <h2 className="font-semibold">{p.count} row{p.count === 1 ? "" : "s"} ready{p.errors.length ? `, ${p.errors.length} with problems` : ""}</h2>
          {p.errors.length > 0 && (
            <ul className="max-h-60 overflow-y-auto rounded-lg bg-red-50 p-3 text-sm text-red-800">
              {p.errors.map((e) => <li key={e.line + e.message}>{t("Line")}{" "}{e.line}: {e.message}</li>)}
            </ul>
          )}
          {p.sample.length > 0 && (
            <table className="table text-xs"><tbody>{p.sample.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table>
          )}
          {p.errors.length === 0 && p.count > 0 && (<>
            {p.kind === "students" && (p.missing?.length ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm" data-testid="missing-consents">
                <p className="font-medium">{t("Consent answers missing from this file")}</p>
                <ul className="mt-1 list-disc space-y-1 ps-5">{p.missing.map((m) => <li key={m.field}>{consentLabels[m.field]} ({m.column}): {fill(t("%s rows, lines %s"), m.count, `${m.lines.join(", ")}${m.count > m.lines.length ? "…" : ""}`)}</li>)}</ul>
                <p className="mt-2">{t("You can still import. EDUCOM never fills in a yes: each student's record shows what is missing until a parent answers.")}</p>
                {!!p.under13 && <p className="mt-1">{fill(t("Learners under 13 without a yes to keeping records: %s. They can't sign in until a parent agrees."), p.under13)}</p>}
              </div>
            ) : <p className="text-sm">{t("Every consent question is answered in this file.")}</p>)}
            <button type="button" className="btn" disabled={pending} onClick={(e) => go("import", e.currentTarget.form!)}>{pending ? t("Importing…") : fill(t("Import %s %s"), p.count, p.kind)}</button>
            <p className="muted text-xs">{t("All rows go in together, or none do.")}</p>
          </>)}
        </div>
      )}

      {state?.created && (
        <div className="card overflow-x-auto">
          <table className="table"><thead><tr><th>{t("Name")}</th><th>{t("Email")}</th><th>{t("Temporary password")}</th></tr></thead>
            <tbody>{state.created.map((c) => <tr key={c.email}><td>{c.name}</td><td>{c.email}</td><td className="font-mono">{c.password ?? t("Existing account, own password")}</td></tr>)}</tbody></table>
        </div>
      )}
    </form>
  );
}
