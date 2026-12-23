import { formatUGX } from "@/lib/money";
import type { ReceiptSettings } from "@/lib/receipt-rules";

export type ReceiptData = {
  receiptNo: string; student: string; admissionNo: string; invoice: string; term: string; paidAt: string; method: string;
  lines: { name: string; amount: number }[]; discount: number; amount: number;
  totals: { due: number; paidToDate: number; balance: number; overpaid: number };
  recordedBy: string | null; code: string | null; verifyUrl: string;
};
export type ReceiptSchool = { name: string; motto: string | null; address: string | null; phone: string | null; email: string | null; colour: string };

function Row({ l, v, strong }: { l: string; v: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-3 py-1 ${strong ? "border-t border-stone-300 font-semibold" : ""}`}><span>{l}</span><span className="tabular-nums">{v}</span></div>;
}

const WIDTH = { a4: "max-w-xl", a5: "max-w-md", thermal: "max-w-[80mm]" } as const;
const PAGE = { a4: "A4", a5: "A5", thermal: "80mm auto" } as const;

/** A fee receipt as printed (C-EDU-046), used by the receipt page and by the live preview in Settings. No hooks, so both can render it. */
export function ReceiptView({ school, layout, d, t = (x: string) => x }: { school: ReceiptSchool; layout: ReceiptSettings; d: ReceiptData; t?: (x: string) => string }) {
  const thermal = layout.paper === "thermal";
  return (
    <div className={`mx-auto w-full ${WIDTH[layout.paper]}`}>
      <style>{`@media print { @page { size: ${PAGE[layout.paper]}; margin: ${thermal ? "3mm" : "12mm"}; } }`}</style>
      <div className={`card space-y-3 overflow-hidden ${thermal ? "p-3 text-xs" : "space-y-4"}`} style={layout.showColour && !thermal ? { borderTop: `6px solid ${school.colour}` } : undefined}>
        <div className="text-center">
          <div className={thermal ? "text-sm font-semibold" : "text-lg font-semibold"} style={layout.showColour && !thermal ? { color: school.colour } : undefined}>{school.name}</div>
          {school.motto && <div className="text-xs italic text-stone-500">{school.motto}</div>}
          {layout.header && <div className={thermal ? "" : "text-sm"}>{layout.header}</div>}
          <div className="text-xs text-stone-500">{[school.address, school.phone, school.email].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="flex items-baseline justify-between border-y border-stone-200 py-2">
          <span className="font-semibold">{t("Receipt")}</span><span className="font-mono">{d.receiptNo}</span>
        </div>
        <div className={`grid gap-2 ${thermal ? "grid-cols-1" : "grid-cols-2 text-sm"}`}>
          <div><div className="label">{t("Student")}</div>{d.student}</div>
          <div><div className="label">{t("Admission no.")}</div>{d.admissionNo}</div>
          <div><div className="label">{t("Invoice")}</div>{d.invoice} · {d.term}</div>
          <div><div className="label">{t("Paid")}</div>{d.paidAt}</div>
          <div><div className="label">{t("Method")}</div>{d.method}</div>
          {layout.showRecordedBy && <div><div className="label">{t("Received by")}</div>{d.recordedBy ?? t("Paid online")}</div>}
        </div>
        <div className={thermal ? "" : "text-sm"}>
          {layout.showLines && d.lines.map((l) => <Row key={l.name} l={l.name} v={formatUGX(l.amount)} />)}
          {layout.showLines && d.discount > 0 && <Row l={t("Discount")} v={`-${formatUGX(d.discount)}`} />}
          {layout.showLines && <Row l={t("Total due")} v={formatUGX(d.totals.due)} strong />}
          <Row l={t("Amount received")} v={formatUGX(d.amount)} strong />
          {layout.showBalance && <Row l={t("Paid to date")} v={formatUGX(d.totals.paidToDate)} />}
          {layout.showBalance && <Row l={d.totals.overpaid ? t("Paid in advance") : t("Balance")} v={formatUGX(d.totals.overpaid || d.totals.balance)} />}
        </div>
        {layout.showSignature && <div className={`grid gap-6 pt-6 ${thermal ? "grid-cols-1" : "grid-cols-2"} text-xs text-stone-600`}><div className="border-t border-stone-400 pt-1">{t("Received by (name)")}</div><div className="border-t border-stone-400 pt-1">{t("Signature and stamp")}</div></div>}
        {layout.showCheckCode && d.code && <p className="text-center text-xs text-stone-600">{t("Check this receipt at")} {d.verifyUrl} {t("with code")} <span className="font-mono font-semibold">{d.code}</span></p>}
        {layout.footer && <p className="border-t border-stone-200 pt-2 text-center text-xs text-stone-500">{layout.footer}</p>}
      </div>
    </div>
  );
}
