"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { ReceiptView, type ReceiptSchool } from "@/components/receipt-view";
import { PAPER_LABEL, PAPERS, type Paper, type ReceiptSettings } from "@/lib/receipt-rules";
import { saveReceiptSettings } from "./actions";
import { useT } from "@/lib/i18n-client";

const SAMPLE = {
  student: "Sample Learner", admissionNo: "ADM/2026/001", invoice: "INV-000123", term: "Term 1", paidAt: "5 Feb 2027, 10:30", method: "MTN MoMo · 1234567890",
  lines: [{ name: "Tuition", amount: 650_000 }, { name: "Meals", amount: 250_000 }], discount: 0, amount: 500_000,
  totals: { due: 900_000, paidToDate: 500_000, balance: 400_000, overpaid: 0 }, recordedBy: "Bursar's name", code: "ABCDE-12345",
};

const BOXES: [keyof ReceiptSettings, string][] = [
  ["showLines", "Show the invoice items"], ["showBalance", "Show the balance left"], ["showColour", "Use the school colour"],
  ["showRecordedBy", "Show who received the money"], ["showSignature", "Add lines to sign and stamp"], ["showCheckCode", "Add a check code (anyone can confirm the receipt is genuine)"],
];

/** Receipt layout with a live preview of a sample receipt (C-EDU-046). The logo waits for uploads. */
export function ReceiptDesigner({ initial, prefix, school, verifyUrl }: { initial: ReceiptSettings; prefix: string; school: ReceiptSchool; verifyUrl: string }) {
  const t = useT();
  const [r, setR] = useState(initial);
  const [pre, setPre] = useState(prefix);
  const set = <K extends keyof ReceiptSettings>(k: K, v: ReceiptSettings[K]) => setR((x) => ({ ...x, [k]: v }));
  return (
    <section className="card grid gap-6 lg:grid-cols-2">
      <ActionForm action={saveReceiptSettings} className="grid content-start gap-4">
        <h2 className="h2">{t("Receipts")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="r-prefix">{t("Receipt number prefix")}</label><input id="r-prefix" name="receiptPrefix" value={pre} onChange={(e) => setPre(e.target.value)} className="input font-mono" required maxLength={8} /></div>
          <div><label className="label" htmlFor="r-paper">{t("Paper")}</label><select id="r-paper" name="paper" value={r.paper} onChange={(e) => set("paper", e.target.value as Paper)} className="input">{PAPERS.map((p) => <option key={p} value={p}>{PAPER_LABEL[p]}</option>)}</select></div>
        </div>
        <div><label className="label" htmlFor="r-header">{t("Line under the school name")}</label><input id="r-header" name="header" value={r.header} onChange={(e) => set("header", e.target.value)} className="input" maxLength={200} placeholder={t("e.g. Bursar's office, P.O. Box 123")} /></div>
        <div><label className="label" htmlFor="r-footer">{t("Footer")}</label><input id="r-footer" name="footer" value={r.footer} onChange={(e) => set("footer", e.target.value)} className="input" maxLength={300} /></div>
        <div className="grid gap-2">{BOXES.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name={k} checked={!!r[k]} onChange={(e) => set(k, e.target.checked as never)} /> {label}</label>
        ))}</div>
        <p className="text-xs text-stone-500">{t("A school logo on receipts comes once file uploads are switched on.")}</p>
        <div><Submit>{t("Save receipt layout")}</Submit></div>
      </ActionForm>
      <div className="min-w-0 rounded-lg bg-stone-100 p-3">
        <p className="mb-2 text-xs font-medium text-stone-500">{t("Preview with made-up details")}</p>
        <ReceiptView t={t} school={school} layout={r} d={{ ...SAMPLE, receiptNo: `${pre.trim().toUpperCase() || "RCP"}-000123`, verifyUrl }} />
      </div>
    </section>
  );
}
