"use client";
import { useState, useTransition } from "react";
import { parseCsv } from "@/lib/csv";
import { reconcileStatement, type ReconcileResult } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";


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
  const t = useT();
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
        if (!rows) { setNote(t("Choose the statement file first.")); return; }
        start(async () => setRes(await reconcileStatement({ from: fd.get("from"), to: fd.get("to"), method: fd.get("method"), rows: rows.slice(0, 5001) })));
      }}>
        <div className="sm:col-span-2"><label className="label" htmlFor="rc-file">{t("Statement (CSV or Excel)")}</label>
          <input id="rc-file" type="file" accept=".csv,.xlsx,text/csv" className="input" onChange={async (e) => {
            const f = e.target.files?.[0]; setRes(null);
            if (!f) return;
            try { const r = await readRows(f); setRows(r); setNote(fill(t("Read %s rows from %s. The file stays on this device."), Math.max(0, r.length - 1), f.name)); }
            catch { setRows(null); setNote(t("That file couldn't be read.")); }
          }} /><p className="mt-1 text-xs text-stone-500">{note || t("It needs Date and Amount columns, and a Description or Reference column helps.")}</p></div>
        <div><label className="label" htmlFor="rc-from">{t("From")}</label><input id="rc-from" type="date" name="from" defaultValue={from} className="input" /></div>
        <div><label className="label" htmlFor="rc-to">{t("To")}</label><input id="rc-to" type="date" name="to" defaultValue={to} className="input" /></div>
        <div><label className="label" htmlFor="rc-m">{t("Payments made by")}</label><select id="rc-m" name="method" className="input"><option value="all">{t("Any way")}</option><option value="bank">{t("Bank")}</option><option value="mtn_momo">MTN MoMo</option><option value="airtel_money">Airtel Money</option><option value="cash">{t("Cash")}</option></select></div>
        <div className="flex items-end sm:col-span-3"><button className="btn" disabled={pending}>{pending ? t("Matching…") : t("Match the statement")}</button></div>
      </form>
      {res && "error" in res && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{res.error}</p>}
      {res && !("error" in res) && (
        <div className="space-y-4">
          <p className="text-sm">{t("Statement")}{" "}{ugx(res.totals.statement)}{" "}{t("· EDUCOM")}{" "}{ugx(res.totals.book)}{" "}{t("· matched")}{" "}{ugx(res.totals.matched)} ({res.matched.length}{" "}{t("lines)")}</p>
          <section className="card overflow-x-auto p-0"><h2 className="px-4 pt-3 font-medium">{t("On the statement but not in EDUCOM (")}{res.unmatched.length})</h2>
            <table className="table text-sm"><thead><tr><th>{t("Line")}</th><th>{t("Date")}</th><th>{t("Amount")}</th><th>{t("Description")}</th></tr></thead>
              <tbody>{res.unmatched.map((l) => <tr key={l.line}><td>{l.line}</td><td>{l.date}</td><td>{ugx(l.amount)}</td><td>{l.text}</td></tr>)}</tbody></table></section>
          <section className="card overflow-x-auto p-0"><h2 className="px-4 pt-3 font-medium">{t("In EDUCOM but not on the statement (")}{res.missing.length})</h2>
            <table className="table text-sm"><thead><tr><th>{t("Receipt")}</th><th>{t("Date")}</th><th>{t("Amount")}</th><th>{t("How")}</th></tr></thead>
              <tbody>{res.missing.map((p, i) => <tr key={i}><td className="font-mono text-xs">{p.receiptNo}</td><td>{p.day}</td><td>{ugx(p.amount)}</td><td>{p.method}</td></tr>)}</tbody></table></section>
          <details className="card"><summary className="cursor-pointer font-medium">{t("Matched (")}{res.matched.length})</summary>
            <table className="table mt-2 text-sm"><thead><tr><th>{t("Line")}</th><th>{t("Date")}</th><th>{t("Amount")}</th><th>{t("Receipt")}</th><th>{t("Matched by")}</th></tr></thead>
              <tbody>{res.matched.map((m) => <tr key={m.line}><td>{m.line}</td><td>{m.date}</td><td>{ugx(m.amount)}</td><td className="font-mono text-xs">{m.receiptNo}</td><td>{m.how}</td></tr>)}</tbody></table></details>
        </div>
      )}
    </div>
  );
}
