"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { buyApiPlan, buySmsCredits, cancelSmsOrder, payInvoice } from "./actions";
import { useT } from "@/lib/i18n-client";

const fmt = (n: number) => `USh ${n.toLocaleString("en-GB")}`;
type Net = { value: "mtn_momo" | "airtel_money"; label: string };

/** Order SMS credits, with the total worked out as the number changes. */
export function BuySms({ price, min, vatRate, vatIncluded, networks, packs }: { price: number; min: number; vatRate: number; vatIncluded: boolean; networks: Net[]; packs: readonly number[] }) {
  const t = useT();
  const [credits, setCredits] = useState(packs.find((p) => p >= min) ?? min);
  const [method, setMethod] = useState<string>(networks[0]?.value ?? "bank");
  const base = credits * price;
  const total = vatRate > 0 && !vatIncluded ? base + Math.round((base * vatRate) / 100) : base;
  return (
    <ActionForm action={buySmsCredits} className="grid gap-3 sm:grid-cols-3">
      <div><label className="label" htmlFor="sms-n">{t("Credits")}</label><input id="sms-n" name="credits" type="number" min={min} max={100000} value={credits} onChange={(e) => setCredits(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="input" />
        <div className="mt-1 flex flex-wrap gap-1">{packs.map((p) => <button type="button" key={p} className="btn-secondary btn-sm" onClick={() => setCredits(p)}>{p.toLocaleString("en-GB")}</button>)}</div></div>
      <div><label className="label" htmlFor="sms-m">{t("Pay by")}</label><select id="sms-m" name="method" value={method} onChange={(e) => setMethod(e.target.value)} className="input">
        {networks.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}<option value="bank">{t("Bank transfer")}</option></select></div>
      {method !== "bank" ? <div><label className="label" htmlFor="sms-p">{t("Phone to prompt")}</label><input id="sms-p" name="phone" type="tel" className="input" placeholder="0772 123456" /></div> : <div />}
      <p className="text-sm sm:col-span-3">{t("Total:")}{" "}<strong>{fmt(total)}</strong>{vatRate > 0 ? (vatIncluded ? ` including VAT at ${vatRate}%` : ` including VAT at ${vatRate}% (${fmt(total - base)})`) : ""}{t(". One credit sends 160 characters to one phone.")}</p>
      <div className="sm:col-span-3"><Submit>{t("Order credits")}</Submit></div>
    </ActionForm>
  );
}

export function BuyApiPlan({ plans, networks }: { plans: { code: string; label: string; total: number; daily: number }[]; networks: Net[] }) {
  const t = useT();
  const [method, setMethod] = useState<string>(networks[0]?.value ?? "bank");
  return (
    <ActionForm action={buyApiPlan} className="grid gap-3 sm:grid-cols-3">
      <div><label className="label" htmlFor="api-plan">{t("Plan")}</label><select id="api-plan" name="plan" className="input">{plans.map((p) => <option key={p.code} value={p.code}>{p.label}: {p.daily.toLocaleString("en-GB")}{" "}{t("calls a day,")}{" "}{fmt(p.total)}{" "}{t("for 30 days")}</option>)}</select></div>
      <div><label className="label" htmlFor="api-m">{t("Pay by")}</label><select id="api-m" name="method" value={method} onChange={(e) => setMethod(e.target.value)} className="input">
        {networks.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}<option value="bank">{t("Bank transfer")}</option></select></div>
      {method !== "bank" ? <div><label className="label" htmlFor="api-p">{t("Phone to prompt")}</label><input id="api-p" name="phone" type="tel" className="input" placeholder="0772 123456" /></div> : <div />}
      <div className="sm:col-span-3"><Submit>{t("Order the plan")}</Submit></div>
    </ActionForm>
  );
}

export function PayInvoice({ invoiceId, networks }: { invoiceId: string; networks: Net[] }) {
  const t = useT();
  return (
    <ActionForm action={payInvoice} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <select name="method" className="input w-auto py-1 text-sm" aria-label={t("Network")}>{networks.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}</select>
      <input name="phone" type="tel" placeholder="0772 123456" className="input w-36 py-1 text-sm" aria-label={t("Phone to prompt")} />
      <Submit className="btn-secondary btn-sm">{t("Pay")}</Submit>
    </ActionForm>
  );
}

export function CancelOrder({ id }: { id: string }) {
  const t = useT();
  return <ActionForm action={cancelSmsOrder}><input type="hidden" name="id" value={id} /><Submit className="btn-secondary btn-sm">{t("Cancel")}</Submit></ActionForm>;
}
