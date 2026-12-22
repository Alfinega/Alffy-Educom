"use client";
import { useState, useTransition } from "react";
import { parseCsv } from "@/lib/csv";
import { reconcileStatement, type ReconcileResult } from "./actions";


async function readRows(file: File): Promise<string[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    const rows = (await readSheet(file)) as unknown[][];
    return rows.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : c == null ? "" : String(c))));
  }
  return parseCsv(await file.text());
}

/** Reads a bank or mobile money statement in the browser and matches it with EDUCOM's cleared payments (C-EDU-044). */
export function ReconcileTool({ from, to, cur = "UGX" }: { from: string; to: string; cur?: string }) {
  const ugx = (n: number) => new Intl.NumberFormat("en-UG", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n);
  const [rows, setRows] = useState<string[][] | null>(null);
  const [note, setNote] = useState("");
  const [res, setRes] = useState<ReconcileResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-4">
      <form className="card grid gap-3 sm:grid-cols-4" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        if (!rows) { setNote("Choose the statement file first."); return; }
        start(async () => setRes(await reconcileStatement({ from: fd.get("from"), to: fd.get("to"), method: fd.get("method"), rows: rows.slice(0, 5001) })));
      }}>
        <div className="sm:col-span-2"><label className="label" htmlFor="rc-file">Statement (CSV or Excel)</label>
          <input id="rc-file" type="file" accept=".csv,.xlsx,text/csv" className="input" onChange={async (e) => {
            const f = e.target.files?.[0]; setRes(null);
            if (!f) return;
            try { const r = await readRows(f); setRows(r); setNote(`Read ${Math.max(0, r.length - 1)} rows from ${f.name}. The file stays on this device.`); }
            catch { setRows(null); setNote("That file couldn't be read."); }
          }} /><p className="mt-1 text-xs text-stone-500">{note || "It needs Date and Amount columns, and a Description or Reference column helps."}</p></div>
        <div><label className="label" htmlFor="rc-from">From</label><input id="rc-from" type="date" name="from" defaultValue={from} className="input" /></div>
        <div><label className="label" htmlFor="rc-to">To</label><input id="rc-to" type="date" name="to" defaultValue={to} className="input" /></div>
        <div><label className="label" htmlFor="rc-m">Payments made by</label><select id="rc-m" name="method" className="input"><option value="all">Any way</option><option value="bank">Bank</option><option value="mtn_momo">MTN MoMo</option><option value="airtel_money">Airtel Money</option><option value="cash">Cash</option></select></div>
        <div className="flex items-end sm:col-span-3"><button className="btn" disabled={pending}>{pending ? "Matching…" : "Match the statement"}</button></div>
      </form>
      {res && "error" in res && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{res.error}</p>}
      {res && !("error" in res) && (
        <div className="space-y-4">
          <p className="text-sm">Statement {ugx(res.totals.statement)} · EDUCOM {ugx(res.totals.book)} · matched {ugx(res.totals.matched)} ({res.matched.length} lines)</p>
          <section className="card overflow-x-auto p-0"><h2 className="px-4 pt-3 font-medium">On the statement but not in EDUCOM ({res.unmatched.length})</h2>
            <table className="table text-sm"><thead><tr><th>Line</th><th>Date</th><th>Amount</th><th>Description</th></tr></thead>
              <tbody>{res.unmatched.map((l) => <tr key={l.line}><td>{l.line}</td><td>{l.date}</td><td>{ugx(l.amount)}</td><td>{l.text}</td></tr>)}</tbody></table></section>
          <section className="card overflow-x-auto p-0"><h2 className="px-4 pt-3 font-medium">In EDUCOM but not on the statement ({res.missing.length})</h2>
            <table className="table text-sm"><thead><tr><th>Receipt</th><th>Date</th><th>Amount</th><th>How</th></tr></thead>
              <tbody>{res.missing.map((p, i) => <tr key={i}><td className="font-mono text-xs">{p.receiptNo}</td><td>{p.day}</td><td>{ugx(p.amount)}</td><td>{p.method}</td></tr>)}</tbody></table></section>
          <details className="card"><summary className="cursor-pointer font-medium">Matched ({res.matched.length})</summary>
            <table className="table mt-2 text-sm"><thead><tr><th>Line</th><th>Date</th><th>Amount</th><th>Receipt</th><th>Matched by</th></tr></thead>
              <tbody>{res.matched.map((m) => <tr key={m.line}><td>{m.line}</td><td>{m.date}</td><td>{ugx(m.amount)}</td><td className="font-mono text-xs">{m.receiptNo}</td><td>{m.how}</td></tr>)}</tbody></table></details>
        </div>
      )}
    </div>
  );
}
