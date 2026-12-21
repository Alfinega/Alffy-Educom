"use client";
import { startTransition, useActionState, useRef } from "react";
import { importTopicsSheet, type SheetState } from "./actions";

/** Upload an Excel workbook, check it, then import it. The same file is sent again for the import step. */
export function ImportTopicsForm() {
  const [state, run, pending] = useActionState<SheetState, FormData>(importTopicsSheet, null);
  const ref = useRef<HTMLFormElement>(null);
  const send = (step: "preview" | "import") => {
    if (!ref.current) return;
    const fd = new FormData(ref.current);
    fd.set("step", step);
    startTransition(() => run(fd));
  };
  const p = state?.preview;
  return (
    <form ref={ref} className="space-y-3" onSubmit={(e) => { e.preventDefault(); send("preview"); }}>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="topics-file">Excel file (.xlsx)</label>
          <input id="topics-file" name="file" type="file" required accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="input" />
        </div>
        <button type="submit" className="btn-secondary" disabled={pending}>{pending ? "Working…" : "Check file"}</button>
        {p && p.errors.length === 0 && p.topics > 0 && (
          <button type="button" className="btn" disabled={pending} onClick={() => send("import")}>Import {p.topics} topic{p.topics === 1 ? "" : "s"}</button>
        )}
      </div>
      {p && (
        <div className="space-y-2 text-sm" data-testid="sheet-preview">
          <p>Found {p.topics} topic{p.topics === 1 ? "" : "s"} and {p.outcomes} learning outcome{p.outcomes === 1 ? "" : "s"}.{p.errors.length === 0 && p.topics > 0 && " No problems found."}</p>
          {p.errors.length > 0 && (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
              <p className="font-medium">Fix these rows in Excel, save and check again:</p>
              <ul className="list-disc pl-5">{p.errors.map((e, i) => <li key={i}>Row {e.line}: {e.message}</li>)}</ul>
            </div>
          )}
          {p.sample.length > 0 && (
            <table className="table text-xs">
              <thead><tr><th>Subject</th><th>Class</th><th>Term</th><th>Topic</th><th>Outcomes</th></tr></thead>
              <tbody>{p.sample.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
            </table>
          )}
          {p.topics > p.sample.length && <p className="muted text-xs">Showing the first {p.sample.length}.</p>}
        </div>
      )}
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{state.ok}</p>}
    </form>
  );
}
