"use client";
import { startTransition, useActionState, useState } from "react";
import { importCsv, type ImportState } from "./actions";

export function ImportTool({ templates }: { templates: { students: string; staff: string } }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(importCsv, null);
  const [kind, setKind] = useState<"students" | "staff">("students");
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
          {(["students", "staff"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2"><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} /> {k === "students" ? "Students with their guardian" : "Staff"}</label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="btn-secondary btn-sm cursor-pointer">Choose CSV file
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} />
          </label>
          <a className="text-brand-700 underline" download={`educom-${kind}-template.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(templates[kind])}`}>Download the template</a>
          <span className="muted">From Excel: File → Save As → CSV. Up to 1,000 rows.</span>
        </div>
        <textarea name="csv" value={csv} onChange={(e) => setCsv(e.target.value)} className="input min-h-40 font-mono text-xs" placeholder={templates[kind]} aria-label="CSV rows" />
        <button className="btn" disabled={pending || !csv.trim()}>{pending ? "Checking…" : "Check the file"}</button>
      </div>

      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{state.ok}</p>}

      {p && (
        <div className="card space-y-3">
          <h2 className="font-semibold">{p.count} row{p.count === 1 ? "" : "s"} ready{p.errors.length ? `, ${p.errors.length} with problems` : ""}</h2>
          {p.errors.length > 0 && (
            <ul className="max-h-60 overflow-y-auto rounded-lg bg-red-50 p-3 text-sm text-red-800">
              {p.errors.map((e) => <li key={e.line + e.message}>Line {e.line}: {e.message}</li>)}
            </ul>
          )}
          {p.sample.length > 0 && (
            <table className="table text-xs"><tbody>{p.sample.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table>
          )}
          {p.errors.length === 0 && p.count > 0 && (<>
            {p.kind === "students" && (
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" className="mt-1" />
                The school holds signed enrolment and data-privacy consent from a parent or guardian for every student in this file.</label>
            )}
            <button type="button" className="btn" disabled={pending} onClick={(e) => go("import", e.currentTarget.form!)}>{pending ? "Importing…" : `Import ${p.count} ${p.kind}`}</button>
            <p className="muted text-xs">All rows go in together, or none do.</p>
          </>)}
        </div>
      )}

      {state?.created && (
        <div className="card overflow-x-auto">
          <table className="table"><thead><tr><th>Name</th><th>Email</th><th>Temporary password</th></tr></thead>
            <tbody>{state.created.map((c) => <tr key={c.email}><td>{c.name}</td><td>{c.email}</td><td className="font-mono">{c.password ?? "Existing account, own password"}</td></tr>)}</tbody></table>
        </div>
      )}
    </form>
  );
}
